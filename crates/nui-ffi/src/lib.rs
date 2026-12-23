//! L4 C ABI exports (bun:ffi host).
//! Threading model: Bun's JS runs on the main thread; a separate `nui-ui` thread runs the winit event loop + Runtime.
//! Commands go from the JS thread to the UI thread over an mpsc channel and wake it via EventLoopProxy; events sit in a mutex-guarded queue for the JS side to poll,
//! and each enqueue calls the JS-registered threadsafe JSCallback to notify (the call enqueues asynchronously and does not block the UI thread).
//! Platform limits: Windows / Linux allow the UI thread to run its own event loop; macOS requires the event loop on the main thread,
//! but Bun's main thread is occupied by JS, so `spawn_window` refuses to create a window on macOS pending host threading model adaptation.

use std::collections::VecDeque;
use std::ffi::c_void;
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::Duration;

use nui_bridge::{
    decode_command, encode_outgoing, Bridge, Command, CreateWindow, Event, EventBatch, Outgoing,
    PROTOCOL_VERSION,
};
use nui_widgets::{HostHooks, Runtime};

const WINDOW_ID: u32 = 0;
const WINDOW_NONE: u32 = u32::MAX;

type Notify = Box<dyn Fn() + Send + Sync>;

struct Control {
    cmd_tx: Sender<Command>,
    wake: Notify,
    exit: Notify,
    join: Option<JoinHandle<()>>,
}

static EVENT_SINK: AtomicUsize = AtomicUsize::new(0);
static NOTIFY_SEQ: AtomicU32 = AtomicU32::new(0);
static QUEUE: OnceLock<Mutex<VecDeque<Vec<u8>>>> = OnceLock::new();
static CONTROL: OnceLock<Mutex<Option<Control>>> = OnceLock::new();

fn queue() -> &'static Mutex<VecDeque<Vec<u8>>> {
    QUEUE.get_or_init(|| Mutex::new(VecDeque::new()))
}

fn control() -> &'static Mutex<Option<Control>> {
    CONTROL.get_or_init(|| Mutex::new(None))
}

/// Push a Rust → TS message into the pending queue and notify the JS side to pull it.
fn push_outgoing(msg: Outgoing) {
    let bytes = encode_outgoing(&msg);
    queue().lock().unwrap().push_back(bytes);
    let sink = EVENT_SINK.load(Ordering::SeqCst);
    if sink != 0 {
        let seq = NOTIFY_SEQ.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
        // SAFETY: sink is created by the JS side as a threadsafe JSCallback and stays alive until it is closed after the UI thread exits.
        let notify: extern "C" fn(u32) = unsafe { std::mem::transmute(sink) };
        notify(seq);
    }
}

struct FfiHooks {
    ready: Option<Sender<Result<(Notify, Notify), String>>>,
    bridge: Bridge,
    cmd_rx: Receiver<Command>,
}

impl FfiHooks {
    fn flush_events(&self) {
        let events = self.bridge.take_events();
        if !events.is_empty() {
            push_outgoing(Outgoing::EventBatch(EventBatch {
                window: WINDOW_ID,
                events,
            }));
        }
    }
}

impl HostHooks for FfiHooks {
    fn started(&mut self, wake: Notify, exit: Notify) {
        if let Some(tx) = self.ready.take() {
            let _ = tx.send(Ok((wake, exit)));
        }
    }

    fn user_event(&mut self, runtime: &mut Runtime) {
        while let Ok(cmd) = self.cmd_rx.try_recv() {
            for msg in self.bridge.handle_command(runtime, cmd) {
                push_outgoing(msg);
            }
        }
        self.flush_events();
    }

    fn after_event(&mut self, _runtime: &mut Runtime) {
        self.flush_events();
    }
}

fn ui_thread(
    opts: CreateWindow,
    cmd_rx: Receiver<Command>,
    ready: Sender<Result<(Notify, Notify), String>>,
) {
    let bridge = Bridge::new();
    let runtime = bridge.runtime();
    let hooks = FfiHooks {
        ready: Some(ready),
        bridge: bridge.clone(),
        cmd_rx,
    };
    if let Err(err) = nui_widgets::run(&opts.title, opts.width, opts.height, runtime, Box::new(hooks))
    {
        eprintln!("[nui-ffi] UI 线程退出：{err}");
    }
    push_outgoing(Outgoing::EventBatch(EventBatch {
        window: WINDOW_ID,
        events: vec![Event::Closed],
    }));
}

fn spawn_window(opts: CreateWindow) -> Option<u32> {
    if cfg!(target_os = "macos") {
        eprintln!("[nui-ffi] macOS 尚未适配：winit 事件循环需要主线程，而 Bun 的 JS 占着主线程");
        return None;
    }
    let mut guard = control().lock().unwrap();
    if guard.is_some() {
        return None;
    }
    let (cmd_tx, cmd_rx) = mpsc::channel::<Command>();
    let (ready_tx, ready_rx) = mpsc::channel::<Result<(Notify, Notify), String>>();
    let join = std::thread::Builder::new()
        .name("nui-ui".into())
        .spawn(move || ui_thread(opts, cmd_rx, ready_tx))
        .ok()?;
    match ready_rx.recv_timeout(Duration::from_secs(15)) {
        Ok(Ok((wake, exit))) => {
            *guard = Some(Control {
                cmd_tx,
                wake,
                exit,
                join: Some(join),
            });
            Some(WINDOW_ID)
        }
        _ => {
            let _ = join.join();
            None
        }
    }
}

/// Protocol version number; the TS side compares it at startup.
#[unsafe(no_mangle)]
pub extern "C" fn nui_protocol_version() -> u32 {
    PROTOCOL_VERSION
}

/// Register the event notification callback: called when the UI thread has pending messages (threadsafe JSCallback, argument is an incrementing sequence number).
#[unsafe(no_mangle)]
pub extern "C" fn nui_set_event_sink(sink: *const c_void) {
    EVENT_SINK.store(sink as usize, Ordering::SeqCst);
}

/// Start the UI thread and create the single window; returns window id (0) on success, u32::MAX on failure.
#[unsafe(no_mangle)]
pub extern "C" fn nui_create_window(
    title: *const u8,
    title_len: u32,
    width: f32,
    height: f32,
) -> u32 {
    if title.is_null() {
        return WINDOW_NONE;
    }
    let Ok(title) = std::str::from_utf8(unsafe { std::slice::from_raw_parts(title, title_len as usize) })
    else {
        return WINDOW_NONE;
    };
    let opts = CreateWindow {
        title: title.to_string(),
        width,
        height,
    };
    spawn_window(opts).unwrap_or(WINDOW_NONE)
}

/// Send an encoded Command (patch, focus, query layout, ...).
#[unsafe(no_mangle)]
pub extern "C" fn nui_send_command(ptr: *const u8, len: u32) {
    if ptr.is_null() {
        return;
    }
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len as usize) };
    let cmd = match decode_command(bytes) {
        Ok(cmd) => cmd,
        Err(err) => {
            eprintln!("[nui-ffi] 丢弃无法解码的命令：{err}");
            return;
        }
    };
    let guard = control().lock().unwrap();
    let Some(ctrl) = guard.as_ref() else {
        return;
    };
    if ctrl.cmd_tx.send(cmd).is_ok() {
        (ctrl.wake)();
    }
}

/// Take one pending message for TS: returns the byte count; 0 means the queue is empty; if the buffer is too small, returns the required length without consuming.
#[unsafe(no_mangle)]
pub extern "C" fn nui_poll_events(out: *mut u8, cap: u32) -> u32 {
    let mut q = queue().lock().unwrap();
    let Some(front) = q.front() else {
        return 0;
    };
    let len = front.len();
    if len > cap as usize {
        return len as u32;
    }
    if !out.is_null() {
        unsafe {
            std::ptr::copy_nonoverlapping(front.as_ptr(), out, len);
        }
    }
    q.pop_front();
    len as u32
}

/// Request the UI thread to exit and wait for cleanup (returns only after the window, Runtime, and Renderer are all released).
#[unsafe(no_mangle)]
pub extern "C" fn nui_shutdown() {
    let ctrl = control().lock().unwrap().take();
    if let Some(mut c) = ctrl {
        (c.exit)();
        if let Some(join) = c.join.take() {
            let _ = join.join();
        }
    }
}
