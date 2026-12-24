//! QuickJS runtime host for dui4 apps.
//! The Rust process embeds QuickJS (rquickjs) and evaluates the JS app bundle.
//! Threading: QuickJS runs on the main thread; a separate `dui4-ui` thread runs the winit event loop + Runtime.
//! Commands go from the JS thread to the UI thread over an mpsc channel; events queue back for the JS side to pull.
//! Packaging: `dui4-qjs pack <bundle.js> <output>` appends the bundle to a copy of this executable and copies non-JS
//! sibling files next to the output as assets. At startup the runtime checks its own executable for that trailer first
//! and otherwise reads the bundle path given on the command line; relative image paths resolve against the bundle
//! directory or the executable's directory.

use std::collections::VecDeque;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::Duration;

mod http;

use dui4_bridge::{
    decode_command, encode_outgoing, Bridge, Command, CreateWindow, Event, EventBatch, Outgoing,
    PROTOCOL_VERSION,
};
use dui4_widgets::{HostHooks, Runtime, WindowOptions};
use rquickjs::{Context, Ctx, Function, Object, Runtime as JsRuntime, TypedArray};

const WINDOW_ID: u32 = 0;
const WINDOW_NONE: u32 = u32::MAX;
const TICK_INTERVAL: Duration = Duration::from_millis(25);
const TRAILER_MAGIC: &[u8; 8] = b"DUI4APP1";
const TRAILER_LEN: usize = 16;

const BOOTSTRAP: &str = include_str!("bootstrap.js");

type Notify = Box<dyn Fn() + Send + Sync>;

struct Control {
    cmd_tx: Sender<Command>,
    wake: Notify,
    exit: Notify,
    join: Option<JoinHandle<()>>,
}

static CONTROL: OnceLock<Mutex<Option<Control>>> = OnceLock::new();
static QUEUE: OnceLock<Mutex<VecDeque<Vec<u8>>>> = OnceLock::new();
static NOTIFY: OnceLock<Mutex<Option<Sender<()>>>> = OnceLock::new();
static STOPPING: AtomicBool = AtomicBool::new(false);
static SYSTEM_FONTS: OnceLock<Vec<String>> = OnceLock::new();
static ASSET_DIR: OnceLock<PathBuf> = OnceLock::new();

fn queue() -> &'static Mutex<VecDeque<Vec<u8>>> {
    QUEUE.get_or_init(|| Mutex::new(VecDeque::new()))
}

fn control() -> &'static Mutex<Option<Control>> {
    CONTROL.get_or_init(|| Mutex::new(None))
}

fn notify_main() {
    if let Some(tx) = NOTIFY.get().and_then(|m| m.lock().unwrap().clone()) {
        let _ = tx.send(());
    }
}

fn push_outgoing(msg: Outgoing) {
    let bytes = encode_outgoing(&msg);
    queue().lock().unwrap().push_back(bytes);
    notify_main();
}

struct RuntimeHooks {
    ready: Option<Sender<Result<(Notify, Notify), String>>>,
    wake: Option<Notify>,
    exit: Option<Notify>,
    bridge: Bridge,
    cmd_rx: Receiver<Command>,
}

impl RuntimeHooks {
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

impl HostHooks for RuntimeHooks {
    fn started(&mut self, wake: Notify, exit: Notify) {
        self.wake = Some(wake);
        self.exit = Some(exit);
    }

    fn window_created(&mut self) {
        if let (Some(tx), Some(wake), Some(exit)) =
            (self.ready.take(), self.wake.take(), self.exit.take())
        {
            let _ = tx.send(Ok((wake, exit)));
        }
    }

    fn theme_changed(&mut self, dark: bool) {
        self.bridge.theme_changed(dark);
    }

    fn window_state_changed(&mut self, maximized: bool) {
        self.bridge.window_state_changed(maximized);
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
    let mut runtime = bridge.runtime();
    if let Some(dir) = ASSET_DIR.get() {
        runtime.set_asset_dir(dir.clone());
    }
    let hooks = RuntimeHooks {
        ready: Some(ready),
        wake: None,
        exit: None,
        bridge: bridge.clone(),
        cmd_rx,
    };
    let options = WindowOptions {
        title: opts.title,
        width: opts.width,
        height: opts.height,
        decorations: opts.decorations,
    };
    if let Err(err) = dui4_widgets::run(options, runtime, Box::new(hooks)) {
        eprintln!("[dui4-qjs] UI thread exited: {err}");
    }
    push_outgoing(Outgoing::EventBatch(EventBatch {
        window: WINDOW_ID,
        events: vec![Event::Closed],
    }));
}

fn spawn_window(opts: CreateWindow) -> Option<u32> {
    if cfg!(target_os = "macos") {
        eprintln!("[dui4-qjs] macOS is not supported yet: winit needs the main thread");
        return None;
    }
    let mut guard = control().lock().unwrap();
    if guard.is_some() {
        return None;
    }
    let (cmd_tx, cmd_rx) = mpsc::channel::<Command>();
    let (ready_tx, ready_rx) = mpsc::channel::<Result<(Notify, Notify), String>>();
    let join = std::thread::Builder::new()
        .name("dui4-ui".into())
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

fn send_command_bytes(bytes: &[u8]) {
    let cmd = match decode_command(bytes) {
        Ok(cmd) => cmd,
        Err(err) => {
            eprintln!("[dui4-qjs] drop undecodable command: {err}");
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

fn shutdown() {
    STOPPING.store(true, Ordering::SeqCst);
    let ctrl = control().lock().unwrap().take();
    if let Some(mut c) = ctrl {
        (c.exit)();
        if let Some(join) = c.join.take() {
            let _ = join.join();
        }
    }
}

fn install_host<'js>(ctx: &Ctx<'js>) -> rquickjs::Result<()> {
    let host = Object::new(ctx.clone())?;

    host.set(
        "protocolVersion",
        Function::new(ctx.clone(), || -> u32 { PROTOCOL_VERSION })?,
    )?;

    host.set(
        "createWindow",
        Function::new(
            ctx.clone(),
            |title: String, width: f64, height: f64, decorations: bool| -> u32 {
                let opts = CreateWindow {
                    title,
                    width: width as f32,
                    height: height as f32,
                    decorations,
                };
                spawn_window(opts).unwrap_or(WINDOW_NONE)
            },
        )?,
    )?;

    host.set(
        "sendCommand",
        Function::new(ctx.clone(), |bytes: TypedArray<'js, u8>| {
            let bytes = unsafe { bytes.as_bytes() }.map(<[u8]>::to_vec);
            if let Some(bytes) = bytes {
                send_command_bytes(&bytes);
            }
        })?,
    )?;

    host.set(
        "httpStart",
        Function::new(ctx.clone(), |bytes: TypedArray<'js, u8>| -> u32 {
            let bytes = unsafe { bytes.as_bytes() }.map(<[u8]>::to_vec);
            let Some(bytes) = bytes else {
                return 0;
            };
            match http::start(&bytes) {
                Ok(id) => id,
                Err(err) => {
                    eprintln!("[dui4-qjs] httpStart failed: {err}");
                    0
                }
            }
        })?,
    )?;

    host.set(
        "httpAbort",
        Function::new(ctx.clone(), |id: u32| {
            http::abort(id);
        })?,
    )?;

    host.set(
        "pollHttp",
        Function::new(
            ctx.clone(),
            |js_ctx: Ctx<'js>| -> rquickjs::Result<Option<TypedArray<'js, u8>>> {
                match http::poll() {
                    Some(bytes) => TypedArray::new_copy(js_ctx, bytes).map(Some),
                    None => Ok(None),
                }
            },
        )?,
    )?;

    host.set(
        "parseUrl",
        Function::new(ctx.clone(), |input: String, base: String| -> Option<String> {
            match http::parse_url(&input, &base) {
                Ok(parsed) => Some(parsed),
                Err(_) => None,
            }
        })?,
    )?;

    host.set(
        "listFonts",
        Function::new(ctx.clone(), || -> String {
            let families = SYSTEM_FONTS.get_or_init(dui4_text::font_families);
            serde_json::to_string(families).unwrap_or_else(|_| "[]".into())
        })?,
    )?;

    host.set(
        "pollEvent",
        Function::new(ctx.clone(), |js_ctx: Ctx<'js>| -> rquickjs::Result<Option<TypedArray<'js, u8>>> {
            let Some(bytes) = queue().lock().unwrap().pop_front() else {
                return Ok(None);
            };
            TypedArray::new_copy(js_ctx, bytes).map(Some)
        })?,
    )?;

    host.set(
        "shutdown",
        Function::new(ctx.clone(), || {
            shutdown();
        })?,
    )?;

    host.set(
        "log",
        Function::new(ctx.clone(), |level: u32, msg: String| match level {
            1 => eprintln!("[js warn] {msg}"),
            2 => eprintln!("[js error] {msg}"),
            _ => println!("[js] {msg}"),
        })?,
    )?;

    ctx.globals().set("__dui4Host", host)?;
    Ok(())
}

fn describe(ctx: &Ctx<'_>, err: rquickjs::Error) -> String {
    if !err.is_exception() {
        return format!("{err}");
    }
    let caught = ctx.catch();
    let message = caught
        .as_exception()
        .and_then(|e| e.message())
        .unwrap_or_default();
    let stack = caught
        .as_object()
        .and_then(|o| o.get::<_, String>("stack").ok())
        .unwrap_or_default();
    if stack.is_empty() {
        format!("exception: {message}")
    } else {
        format!("exception: {message}\n{stack}")
    }
}

fn drain_jobs(ctx: &Ctx<'_>) -> Result<(), String> {
    ctx.drain_jobs()
        .map_err(|err| format!("pending job failed: {err}"))
}

fn split_embedded(bytes: &[u8]) -> Option<(&[u8], &[u8])> {
    if bytes.len() < TRAILER_LEN {
        return None;
    }
    let trailer = &bytes[bytes.len() - TRAILER_LEN..];
    if &trailer[8..] != TRAILER_MAGIC {
        return None;
    }
    let len = u64::from_le_bytes(trailer[..8].try_into().ok()?) as usize;
    let end = bytes.len().checked_sub(TRAILER_LEN)?.checked_sub(len)?;
    Some((&bytes[..end], &bytes[end..end + len]))
}

fn executable_bytes() -> Result<Vec<u8>, String> {
    let exe = std::env::current_exe()
        .map_err(|err| format!("cannot locate current executable: {err}"))?;
    fs::read(&exe).map_err(|err| format!("cannot read {}: {err}", exe.display()))
}

fn asset_dir_for(path: &Path) -> Option<PathBuf> {
    let dir = path.parent().filter(|p| !p.as_os_str().is_empty())?;
    if dir.is_absolute() {
        Some(dir.to_path_buf())
    } else {
        std::env::current_dir().ok().map(|cwd| cwd.join(dir))
    }
}

fn load_bundle(arg: Option<&str>) -> Result<(String, Option<PathBuf>), String> {
    let self_bytes = executable_bytes()?;
    let (bundle, asset_dir) = if let Some((_, embedded)) = split_embedded(&self_bytes) {
        let dir = std::env::current_exe()
            .ok()
            .and_then(|exe| asset_dir_for(&exe));
        (embedded.to_vec(), dir)
    } else if let Some(path) = arg {
        let path = Path::new(path);
        let bytes = fs::read(path)
            .map_err(|err| format!("cannot read bundle {}: {err}", path.display()))?;
        (bytes, asset_dir_for(path))
    } else {
        return Err(usage());
    };
    let bundle =
        String::from_utf8(bundle).map_err(|err| format!("bundle is not valid UTF-8: {err}"))?;
    Ok((bundle, asset_dir))
}

fn copy_bundle_assets(bundle_path: &Path, out_path: &Path) -> Result<(), String> {
    let Some(src_dir) = bundle_path.parent().filter(|p| !p.as_os_str().is_empty()) else {
        return Ok(());
    };
    let dst_dir = match out_path.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => Path::new("."),
    };
    if src_dir == dst_dir {
        return Ok(());
    }
    let entries = match fs::read_dir(src_dir) {
        Ok(entries) => entries,
        Err(_) => return Ok(()),
    };
    for entry in entries {
        let entry = entry.map_err(|err| format!("cannot read {}: {err}", src_dir.display()))?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let is_js = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("js"));
        if is_js {
            continue;
        }
        let dest = dst_dir.join(entry.file_name());
        fs::copy(&path, &dest).map_err(|err| {
            format!(
                "cannot copy {} to {}: {err}",
                path.display(),
                dest.display()
            )
        })?;
    }
    Ok(())
}

/// Flips the PE subsystem from console to GUI so packed apps launch without a console window.
/// The console's conhost window shares the process taskbar group and its generic icon would
/// otherwise override the window icon on the taskbar button.
#[cfg(windows)]
fn make_gui_subsystem(bytes: &mut [u8]) -> Result<(), String> {
    if bytes.len() < 0x40 {
        return Err("file too small to be a PE".into());
    }
    let pe = i32::from_le_bytes(bytes[0x3C..0x40].try_into().unwrap()) as usize;
    if bytes.len() < pe + 24 + 70 || &bytes[pe..pe + 4] != b"PE\0\0" {
        return Err("missing PE signature".into());
    }
    let magic = u16::from_le_bytes(bytes[pe + 24..pe + 26].try_into().unwrap());
    if magic != 0x10B && magic != 0x20B {
        return Err(format!("unexpected optional header magic {magic:#X}"));
    }
    let sub = pe + 24 + 68;
    if u16::from_le_bytes(bytes[sub..sub + 2].try_into().unwrap()) == 3 {
        bytes[sub..sub + 2].copy_from_slice(&2u16.to_le_bytes());
    }
    Ok(())
}

#[cfg(not(windows))]
fn make_gui_subsystem(_bytes: &mut [u8]) -> Result<(), String> {
    Ok(())
}

fn pack(bundle_path: &Path, out_path: &Path) -> Result<(), String> {
    let bundle = fs::read(bundle_path)
        .map_err(|err| format!("cannot read bundle {}: {err}", bundle_path.display()))?;
    let self_bytes = executable_bytes()?;
    let runtime = split_embedded(&self_bytes)
        .map(|(runtime, _)| runtime)
        .unwrap_or(&self_bytes);
    let mut runtime = runtime.to_vec();
    make_gui_subsystem(&mut runtime)?;
    if let Some(parent) = out_path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("cannot create {}: {err}", parent.display()))?;
        }
    }
    let mut file = fs::File::create(out_path)
        .map_err(|err| format!("cannot create {}: {err}", out_path.display()))?;
    file.write_all(&runtime)
        .and_then(|_| file.write_all(&bundle))
        .and_then(|_| file.write_all(&(bundle.len() as u64).to_le_bytes()))
        .and_then(|_| file.write_all(TRAILER_MAGIC))
        .and_then(|_| file.flush())
        .map_err(|err| format!("cannot write {}: {err}", out_path.display()))?;
    if let Ok(exe) = std::env::current_exe() {
        if let Ok(perm) = fs::metadata(exe).map(|meta| meta.permissions()) {
            let _ = fs::set_permissions(out_path, perm);
        }
    }
    copy_bundle_assets(bundle_path, out_path)
}

fn run_bundle(bundle: &str) -> Result<(), String> {
    let (notify_tx, notify_rx) = mpsc::channel::<()>();
    *NOTIFY.get_or_init(|| Mutex::new(None)).lock().unwrap() = Some(notify_tx);

    let js_rt =
        JsRuntime::new().map_err(|err| format!("failed to create QuickJS runtime: {err}"))?;
    let ctx = Context::full(&js_rt)
        .map_err(|err| format!("failed to create QuickJS context: {err}"))?;

    let init = ctx.with(|ctx| -> Result<(), String> {
        install_host(&ctx).map_err(|err| describe(&ctx, err))?;
        ctx.eval::<(), _>(BOOTSTRAP)
            .map_err(|err| describe(&ctx, err))?;
        ctx.eval::<(), _>(bundle)
            .map_err(|err| describe(&ctx, err))?;
        drain_jobs(&ctx)
    });
    if let Err(err) = init {
        shutdown();
        return Err(err);
    }

    while !STOPPING.load(Ordering::SeqCst) {
        let _ = notify_rx.recv_timeout(TICK_INTERVAL);
        while notify_rx.try_recv().is_ok() {}

        let tick = ctx.with(|ctx| -> Result<(), String> {
            if let Ok(pump) = ctx.globals().get::<_, Function>("__dui4Pump") {
                pump.call::<_, ()>(())
                    .map_err(|err| describe(&ctx, err))?;
            }
            if let Ok(timers) = ctx.globals().get::<_, Function>("__dui4RunTimers") {
                timers
                    .call::<_, ()>(())
                    .map_err(|err| describe(&ctx, err))?;
            }
            if let Ok(pump) = ctx.globals().get::<_, Function>("__dui4PumpHttp") {
                pump.call::<_, ()>(())
                    .map_err(|err| describe(&ctx, err))?;
            }
            drain_jobs(&ctx)
        });
        if let Err(err) = tick {
            shutdown();
            return Err(err);
        }
    }
    Ok(())
}

fn usage() -> String {
    "usage: dui4-qjs <bundle.js> | dui4-qjs pack <bundle.js> <output>".into()
}

fn real_main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("pack") {
        if args.len() != 4 {
            return Err(usage());
        }
        return pack(Path::new(&args[2]), Path::new(&args[3]));
    }
    if args.len() > 2 {
        return Err(usage());
    }
    dui4_gfx::start_prewarm();
    let (bundle, asset_dir) = load_bundle(args.get(1).map(String::as_str))?;
    if let Some(dir) = asset_dir {
        let _ = ASSET_DIR.set(dir);
    }
    run_bundle(&bundle)
}

fn main() {
    if let Err(err) = real_main() {
        eprintln!("[dui4-qjs] {err}");
        std::process::exit(1);
    }
}
