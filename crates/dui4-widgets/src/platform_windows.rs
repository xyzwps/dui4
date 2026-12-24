//! Windows native hit testing for undecorated windows: subclasses the winit window proc so the
//! app-composed title bar gets native drag, Snap Layouts, caption clicks and resize borders.

use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::mem::size_of;

use winit::event_loop::EventLoopProxy;
use winit::raw_window_handle::{HasWindowHandle, RawWindowHandle};
use winit::window::Window;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};
use windows_sys::Win32::Graphics::Gdi::ScreenToClient;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT,
};
use windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallWindowProcW, DefWindowProcW, GetClientRect, IsZoomed, LoadImageW, PostMessageW,
    SetClassLongPtrW, GCLP_HICON, GCLP_HICONSM, IMAGE_ICON, LR_DEFAULTSIZE, LR_SHARED, SC_MAXIMIZE,
    SC_MINIMIZE, SC_RESTORE, SetWindowLongPtrW, GWLP_WNDPROC, HTBOTTOM, HTBOTTOMLEFT,
    HTBOTTOMRIGHT, HTCAPTION, HTCLIENT, HTCLOSE, HTLEFT, HTMAXBUTTON, HTMINBUTTON, HTRIGHT,
    HTTOP, HTTOPLEFT, HTTOPRIGHT, WM_CLOSE, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN,
    WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WM_SYSCOMMAND,
};

use crate::app::HostSignal;
use crate::element::WindowRole;
use crate::runtime::WindowHitRegion;

/// Width of the resize border along the window edges, in logical pixels.
const RESIZE_BORDER: f32 = 8.0;

thread_local! {
    static OLD_PROC: Cell<isize> = const { Cell::new(0) };
    static REGIONS: RefCell<Vec<WindowHitRegion>> = const { RefCell::new(Vec::new()) };
    static SCALE: Cell<f32> = const { Cell::new(1.0) };
    static PROXY: RefCell<Option<EventLoopProxy<HostSignal>>> = const { RefCell::new(None) };
}

/// Groups all windows of the process under one taskbar button. Explorer caches the button icon
/// per AppUserModelID, so the id must stay stable per release but be rotated when the icon
/// story changes.
pub(crate) fn set_app_id() {
    let app_id: Vec<u16> = "com.dui4.app.v4\0".encode_utf16().collect();
    unsafe { SetCurrentProcessExplicitAppUserModelID(app_id.as_ptr()) };
}

/// The Windows 11 taskbar button reads the window class icon, not the per-window icons set by
/// WM_SETICON (winit leaves the class icon null, so the button falls back to the generic app
/// icon). Attach the exe's embedded icon to the class before the window is shown.
pub(crate) fn set_class_icon(window: &Window) {
    let Ok(handle) = window.window_handle() else {
        return;
    };
    let RawWindowHandle::Win32(win32) = handle.as_raw() else {
        return;
    };
    let hwnd = win32.hwnd.get();
    let icon = unsafe {
        LoadImageW(
            GetModuleHandleW(std::ptr::null()),
            1 as *const u16,
            IMAGE_ICON,
            0,
            0,
            LR_DEFAULTSIZE | LR_SHARED,
        )
    };
    if icon == 0 {
        return;
    }
    unsafe {
        SetClassLongPtrW(hwnd, GCLP_HICONSM, icon);
        SetClassLongPtrW(hwnd, GCLP_HICON, icon);
    }
}

pub(crate) fn install(window: &Window, proxy: EventLoopProxy<HostSignal>) {
    let Ok(handle) = window.window_handle() else {
        return;
    };
    let RawWindowHandle::Win32(win32) = handle.as_raw() else {
        return;
    };
    let hwnd = win32.hwnd.get();
    let old = unsafe {
        SetWindowLongPtrW(
            hwnd,
            GWLP_WNDPROC as i32,
            subclass_proc as *const () as usize as isize,
        )
    };
    OLD_PROC.with(|p| p.set(old));
    PROXY.with(|p| *p.borrow_mut() = Some(proxy));
    let round = DWMWCP_ROUND;
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &round as *const _ as *const c_void,
            size_of::<i32>() as u32,
        );
    }
}

pub(crate) fn set_hit_regions(regions: &[WindowHitRegion], scale: f32) {
    REGIONS.with(|r| *r.borrow_mut() = regions.to_vec());
    SCALE.with(|s| s.set(scale));
}

fn proxy_event(event: HostSignal) {
    PROXY.with(|p| {
        if let Some(proxy) = p.borrow().as_ref() {
            let _ = proxy.send_event(event);
        }
    });
}

fn role_for_hit(ht: u32) -> Option<WindowRole> {
    match ht {
        HTMINBUTTON => Some(WindowRole::Minimize),
        HTMAXBUTTON => Some(WindowRole::Maximize),
        HTCLOSE => Some(WindowRole::Close),
        _ => None,
    }
}

fn hit_code(role: WindowRole) -> u32 {
    match role {
        WindowRole::Drag => HTCAPTION,
        WindowRole::Minimize => HTMINBUTTON,
        WindowRole::Maximize => HTMAXBUTTON,
        WindowRole::Close => HTCLOSE,
    }
}

fn lparam_point(lparam: LPARAM) -> (i32, i32) {
    let x = (lparam & 0xFFFF) as u16 as i16 as i32;
    let y = ((lparam >> 16) & 0xFFFF) as u16 as i16 as i32;
    (x, y)
}

unsafe fn hit_test(hwnd: HWND, lparam: LPARAM) -> u32 {
    let (sx, sy) = lparam_point(lparam);
    let mut pt = POINT { x: sx, y: sy };
    unsafe {
        ScreenToClient(hwnd, &mut pt);
    }
    let x = pt.x as f32;
    let y = pt.y as f32;
    let scale = SCALE.with(|s| s.get());

    if unsafe { IsZoomed(hwnd) } == 0 {
        let mut rc = RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        unsafe {
            GetClientRect(hwnd, &mut rc);
        }
        let border = RESIZE_BORDER * scale;
        let left = x < border;
        let right = x >= rc.right as f32 - border;
        let top = y < border;
        let bottom = y >= rc.bottom as f32 - border;
        let code = match (left, right, top, bottom) {
            (true, _, true, _) => Some(HTTOPLEFT),
            (_, true, true, _) => Some(HTTOPRIGHT),
            (true, _, _, true) => Some(HTBOTTOMLEFT),
            (_, true, _, true) => Some(HTBOTTOMRIGHT),
            (true, _, _, _) => Some(HTLEFT),
            (_, true, _, _) => Some(HTRIGHT),
            (_, _, true, _) => Some(HTTOP),
            (_, _, _, true) => Some(HTBOTTOM),
            _ => None,
        };
        if let Some(code) = code {
            return code;
        }
    }

    REGIONS.with(|regions| {
        for region in regions.borrow().iter().rev() {
            let [rx, ry, rw, rh] = region.rect;
            if x >= rx && x < rx + rw && y >= ry && y < ry + rh {
                return hit_code(region.role);
            }
        }
        HTCLIENT
    })
}

unsafe extern "system" fn subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_NCHITTEST => {
            return unsafe { hit_test(hwnd, lparam) } as LRESULT;
        }
        WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => {
            let ht = (wparam & 0xFFFF) as u32;
            if let Some(role) = role_for_hit(ht) {
                match role {
                    WindowRole::Minimize => unsafe {
                        PostMessageW(hwnd, WM_SYSCOMMAND, SC_MINIMIZE as usize, 0);
                    },
                    WindowRole::Maximize => {
                        let cmd = if unsafe { IsZoomed(hwnd) } != 0 {
                            SC_RESTORE
                        } else {
                            SC_MAXIMIZE
                        };
                        unsafe {
                            PostMessageW(hwnd, WM_SYSCOMMAND, cmd as usize, 0);
                        }
                    }
                    WindowRole::Close => unsafe {
                        PostMessageW(hwnd, WM_CLOSE, 0, 0);
                    },
                    WindowRole::Drag => {}
                }
                return 0;
            }
        }
        WM_NCMOUSEMOVE => {
            let mut track = TRACKMOUSEEVENT {
                cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                dwFlags: TME_LEAVE | TME_NONCLIENT,
                hwndTrack: hwnd,
                dwHoverTime: 0,
            };
            unsafe {
                TrackMouseEvent(&mut track);
            }
            let (sx, sy) = lparam_point(lparam);
            let mut pt = POINT { x: sx, y: sy };
            unsafe {
                ScreenToClient(hwnd, &mut pt);
            }
            proxy_event(HostSignal::WindowHover {
                x: pt.x as f32,
                y: pt.y as f32,
                inside: true,
            });
        }
        WM_NCMOUSELEAVE => {
            proxy_event(HostSignal::WindowHover {
                x: 0.0,
                y: 0.0,
                inside: false,
            });
        }
        _ => {}
    }
    let old = OLD_PROC.with(|p| p.get());
    if old != 0 {
        let proc: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT =
            unsafe { std::mem::transmute(old as *const c_void) };
        unsafe { CallWindowProcW(Some(proc), hwnd, msg, wparam, lparam) }
    } else {
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }
}
