//! L4 C ABI 导出（bun:ffi 宿主）。
//! 线程模型：Bun 的 JS 在主线程；这里另起一个 `nui-ui` 线程跑 winit 事件循环 + Runtime。
//! 命令经 mpsc 通道从 JS 线程送到 UI 线程并用 EventLoopProxy 唤醒；事件经互斥队列等 JS 侧轮询，
//! 每次入队后调用 JS 注册的 threadsafe JSCallback 通知（该调用是异步入队，不会阻塞 UI 线程）。
//! 平台限制：Windows / Linux 允许 UI 线程独立跑事件循环；macOS 要求事件循环占主线程，
//! 而 Bun 主线程被 JS 占着，因此 macOS 上 `spawn_window` 会直接拒绝建窗，待宿主线程模型适配。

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

/// 把一条 Rust → TS 消息塞进待取队列并通知 JS 侧来拉。
fn push_outgoing(msg: Outgoing) {
    let bytes = encode_outgoing(&msg);
    queue().lock().unwrap().push_back(bytes);
    let sink = EVENT_SINK.load(Ordering::SeqCst);
    if sink != 0 {
        let seq = NOTIFY_SEQ.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
        // SAFETY: sink 由 JS 侧用 threadsafe JSCallback 创建并保持存活，直到 UI 线程退出后才 close。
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

/// 协议版本号；TS 侧启动时先比对。
#[unsafe(no_mangle)]
pub extern "C" fn nui_protocol_version() -> u32 {
    PROTOCOL_VERSION
}

/// 注册事件通知回调：UI 线程有消息待取时调用（threadsafe JSCallback，参数是递增序号）。
#[unsafe(no_mangle)]
pub extern "C" fn nui_set_event_sink(sink: *const c_void) {
    EVENT_SINK.store(sink as usize, Ordering::SeqCst);
}

/// 起 UI 线程并创建唯一窗口；成功返回窗口 id（0），失败返回 u32::MAX。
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

/// 发送一条已编码的 Command（补丁、聚焦、查询布局……）。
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

/// 取走一条待发给 TS 的消息：返回字节数；0 表示队列空；缓冲不够时返回所需长度但不消费。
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

/// 请求 UI 线程退出并等待其收尾（窗口、Runtime、Renderer 全部释放后才返回）。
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
