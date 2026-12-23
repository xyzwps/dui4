# nui 架构设计（v0 草案）

> 定位：自绘式跨平台 GUI 库。Rust 核心（wgpu 渲染），提供 Rust API 和 TS API 两个面，面向外部开发者。
> TS 面以 npm 包发布，宿主是 Bun，能用 `bun build --compile` 打成一个原生可执行文件。
> 本文档定三件事：怎么分层、每层提供什么 API、每层怎么选型。待拍板项统一放 §9。

## 1. 边界

- 做：Windows / macOS / Linux 桌面；所有像素自己画；文本编辑、IME、无障碍按通用库标准做。
- 不做：移动端、Web、原生控件桥接。

## 2. 总分层

```
┌──────────────────────────────────────────────┐
│ L5 组件库与工具（设计系统、devtools、CLI）      │
├──────────────────────────────────────────────┤
│ L4 语言面（TS 面 / Rust 面）+ 桥协议           │
├──────────────────────────────────────────────┤
│ L3 组件与交互层   nui-widgets                  │
│    声明式元素 → reconcile → 节点树增量更新      │
│    状态 / 焦点 / 手势 / 文本编辑 / 动画 / 主题  │
├──────────────────────────────────────────────┤
│ L2 场景与布局层   nui-core::scene, nui-layout  │
│    保留节点树、样式、布局计算、命中测试、事件路由│
├──────────────────────────────────────────────┤
│ L1 图形层        nui-gfx, nui-text             │
│    DrawList → 批处理 → wgpu；文本整形；图集     │
├──────────────────────────────────────────────┤
│ L0 平台层        nui-platform                  │
│    窗口 / 事件循环 / GPU surface / IME / 剪贴板 │
│    光标 / 无障碍接入 / 字体枚举 / DPI           │
└──────────────────────────────────────────────┘
```

三条原则：

1. **依赖只向下。** 上层调下层公开 API，下层不知道上层存在。
2. **OS 的归 OS，其余自绘。** 平台只保留窗口、事件循环、输入、IME、剪贴板、光标、无障碍接入、字体枚举、DPI；控件一律自绘。
3. **易变点留缝。** 平台、渲染器、文本引擎、布局算法四个点用 trait 隔离，换实现不动上层。

## 3. 各层职责与 API

### L0 平台层 `nui-platform`

职责：封装 OS 能力，把平台事件翻译成 nui 自己的事件枚举。事件循环归这一层，内部首选 winit，对外不暴露 winit 类型。

```rust
pub struct WindowOptions {
    pub title: String,
    pub size: PhysicalSize,
    pub min_size: Option<PhysicalSize>,
    pub decorations: bool,
    pub transparent: bool,
}

pub trait WindowHandle {
    fn raw_window_handle(&self) -> RawWindowHandle;
    fn size(&self) -> PhysicalSize;
    fn scale_factor(&self) -> f32;
    fn request_redraw(&self);
    fn set_title(&self, title: &str);
    fn set_cursor(&self, cursor: Cursor);
    fn set_ime_cursor_area(&self, area: Rect);
}

pub trait Platform {
    fn clipboard(&self) -> &dyn Clipboard;
    fn fonts(&self) -> &dyn FontRegistry;
    fn accessibility(&self) -> &dyn Accessibility;
    fn system_theme(&self) -> ThemeKind;
    fn run(&mut self, handler: impl FnMut(&mut dyn Platform, PlatformEvent));
}

pub enum PlatformEvent {
    PointerDown { window: WindowId, pos: Point, button: MouseButton, modifiers: Modifiers },
    PointerMove { window: WindowId, pos: Point },
    PointerUp { window: WindowId, pos: Point, button: MouseButton },
    Wheel { window: WindowId, delta: Point, phase: ScrollPhase },
    Key { window: WindowId, event: KeyEvent },
    Ime { window: WindowId, event: ImeEvent }, // Preedit / Commit / Disable
    Focus { window: WindowId, focused: bool },
    Resize { window: WindowId, size: PhysicalSize },
    ScaleFactorChanged { window: WindowId, scale: f32 },
    CloseRequested { window: WindowId },
}
```

### L1 图形层 `nui-gfx` + `nui-text`

职责：GPU 设备/surface、绘制指令批处理、字形与图片图集、裁剪/变换/图层、脏区重绘。`Frame` 只收绘制指令，不碰节点树。

```rust
pub trait Renderer {
    fn begin_frame(&mut self, target: SurfaceId, size: PhysicalSize, scale: f32) -> Frame;
    fn present(&mut self, frame: Frame);
}

pub enum PaintOp {
    Quad { rect: Rect, radii: Corners, fill: Brush, stroke: Option<Stroke>, shadow: Option<Shadow> },
    Path { path: PathId, fill: Option<Brush>, stroke: Option<Stroke> },
    TextRun { run: TextRunId, origin: Point },
    Image { image: ImageId, dst: Rect, src: Option<Rect>, fit: ImageFit },
    PushClip(Rect), PopClip,
    PushTransform(Affine), PopTransform,
    PushLayer(LayerProps), PopLayer, // 阴影/模糊等离屏合成
}
```

文本引擎（`nui-text`）：整形、换行、字体回退、`TextRun` 缓存，对外只暴露 `shape(text, style, width) -> TextRun`。IME 文本编辑模型不放这里，放 L3。

### L2 场景与布局层 `nui-core::scene` + `nui-layout`

职责：保留节点树（arena 存储）、样式、布局计算与缓存、命中测试、事件路由原语（capture → target → bubble、指针捕获）。

```rust
pub struct NodeId(u64);

pub struct Node {
    pub style: Style,      // 布局 + 绘制 + 变换 + 裁剪 + 交互标记
    pub children: Vec<NodeId>,
    pub layout: LayoutBox, // 布局结果（物理像素）
    pub flags: NodeFlags,  // dirty / interactive / clip / ...
}

impl Tree {
    pub fn create(&mut self, style: Style) -> NodeId;
    pub fn update(&mut self, node: NodeId, style: Style);
    pub fn set_children(&mut self, node: NodeId, children: &[NodeId]);
    pub fn remove(&mut self, node: NodeId);

    pub fn layout(&mut self, root: NodeId, constraint: Size);
    pub fn paint(&self, root: NodeId, frame: &mut Frame);
    pub fn hit_test(&self, root: NodeId, p: Point) -> Vec<NodeId>; // 命中栈，顶 → 底
}

pub trait LayoutEngine {
    fn compute(&mut self, tree: &mut Tree, root: NodeId, avail: Size);
}
```

- **布局只有 flex**：可见节点一律是 flex 容器，不做 grid / block / inline 那套。
- **`display` 只有两个值**：`visible`、`none`。`none` 既不参与布局也不绘制（不是 CSS 的 `visibility: hidden`）。
- 其余样式照 CSS 常用子集：padding/margin、尺寸、背景、边框、圆角、文字。
- 布局增量：脏标记向上冒泡，未变子树复用上次结果。

### L3 组件与交互层 `nui-widgets`

职责：把"状态一变就重写整棵描述树"压成对 L2 的最小变更，并提供所有交互子系统。

```rust
// 声明式元素描述：轻量，每次 build 重新产生
pub enum Element {
    View(ViewProps, Vec<Element>),
    Text(TextProps),
    Image(ImageProps),
    Button(ButtonProps, Box<Element>),
    Input(InputProps),
    Scroll(ScrollProps, Vec<Element>),
    Custom(Box<dyn CustomElement>),
}

pub trait CustomElement {
    fn build(&self, cx: &mut BuildCx) -> Element;
    fn apply(&mut self, node: NodeId, cx: &mut ApplyCx);
}

pub fn mount(root: impl Fn(&mut BuildCx) -> Element, window: WindowId) -> Handle;
```

- **Reconcile**：同 key 同类型复用节点并调 `apply`，否则重建子树。脏标记一帧结束统一 layout + paint。
- **状态**：细粒度 signal。状态变化只重跑订阅它的组件。
- **交互服务**（都是独立模块）：
  - `FocusManager`：tab 顺序、焦点环、键盘导航
  - `Gesture`：点击/双击/长按/拖拽/滚轮；滚动物理曲线
  - `TextInputController`：光标、选区、预编辑（preedit），对接平台 IME 事件——重点模块
  - `AnimationDriver`：帧驱动插值、过渡
  - `Overlay`：popover / tooltip / 菜单的独立图层
  - `Theme`：设计 token → 样式解析
- 内置基础控件：View、Text、Image、Button、Input、Scroll、Checkbox、Radio、Switch、List 等。

### L4 语言面与桥 `nui-bridge`

Rust 面和 TS 面共用一条协议。

**命令（TS → Rust）**

```text
CreateWindow { ... }
Patch { ops: Vec<TreeOp> }   // Insert / Update / Remove / Move
Focus { node } / Blur { node }
EventReply { callback, handled }
QueryLayout { node }
```

**事件（Rust → TS）**

```text
EventBatch { window, events: [Press(node), Hover(node), Focus(node), TextChange(node, s), ...] }
LayoutResult { node, rect }
```

- 回调按 id 注册，Rust 触发时只带 id，TS 按 id 找函数。
- 编码：`serde` + `postcard`（备选 msgpack），带协议版本号。
- 调度：每轮 JS 执行结束把变更攒一批送进 Rust；Rust 每帧只收一次。反过来事件也攒批。
- **只有交互回调过桥**：布局、绘制、命中测试、滚动、光标移动全在 Rust 侧，不经手 JS。

TS 面概念 API：

```ts
import { mount, signal, View, Text, Button } from "@nui/core";

function Counter() {
  const n = signal(0);
  return View({ class: "col", gap: 8 }, [
    Text(`clicked ${n()} times`),
    Button({ onPress: () => n(n() + 1) }, "add"),
  ]);
}

mount(Counter, { title: "nui demo", width: 800, height: 600 });
```

TS 侧做虚拟树 diff，产出 `TreeOp` 发过去。Rust 面直接调 L3，不走协议，适合纯 Rust 宿主和内部测试。

另提供 Solid 绑定 `@nui/solid`（Solid 2.0 + `@solidjs/universal` 自定义渲染器）：

```tsx
import { createSignal } from "solid-js";
import { mount } from "@nui/solid";

function Counter() {
  const [n, setN] = createSignal(0);
  return (
    <view direction="column" gap={8}>
      <text>clicked {n()} times</text>
      <button onPress={() => setN((v) => v + 1)}>add</button>
    </view>
  );
}

mount(Counter, { title: "nui demo", width: 800, height: 600 });
```

- 共用层：`@nui/core` 的子路径 `./protocol`、`./spec`、`./theme`、`./host` 抽出了协议类型、属性转换、主题和窗口会话（回调表、批量 Patch、关闭流程）；内置 mini 运行时与 Solid 绑定共用，原生 DLL 只被 `./host` 拉入。
- 细粒度更新：Solid 信号只把变化的节点翻成 `update`，结构变化翻成 `insert`/`move`/`remove` 批；`<text>` 的文本子节点在 JS 侧合并成单个 `text` 节点的 `content`，不产生子节点；主题切换标脏整棵已挂载树重算默认 token。内置标签用小写，自定义组件用大写。
- 编译：Bun 插件（`@nui/solid/plugin`）用 `@solidjs/babel-plugin`（`generate: "universal", moduleName: "@nui/solid"`）+ `@babel/preset-typescript` 编译 `.tsx`；应用 `tsconfig` 的 `jsxImportSource` 指向 `@nui/solid`，由包内 `./jsx-runtime` / `./jsx-dev-runtime` 提供 JSX 类型。`bun build --compile` 不读 bunfig 的 preload 插件，打包走编程式 `Bun.build({ plugins })`。Bun 默认按 `node` 条件解析 `solid-js` 会拿到无响应性的 server 构建，运行/测试/打包需 `--conditions=browser`（`just run-ts-solid` / `test-solid` / `pack-solid` 已带）。

**宿主落地：npm 包 + Bun 可执行**

- 语言面发 npm 包：`@nui/core`（TS 构建出的 JS + 类型声明）。原生库按平台分包，走 `optionalDependencies`（`@nui/core-win32-x64` / `darwin-arm64` / `linux-x64` …），装包时按平台拉对应二进制。esbuild / swc 都是这套路。
- 宿主是 Bun：`bun build --compile` 把 JS 和 Bun 运行时打成一个单文件原生可执行程序。
- Bun 的 JS 在主线程，Rust 核心的 UI 线程和事件循环单独开线程跑（Windows / Linux 可行，macOS 见 §5）。
- 两个桥接方案：

| 桥接 | 优点 | 代价 |
|---|---|---|
| C ABI cdylib + `bun:ffi` | 接口薄，Bun 原生，`JSCallback`（threadsafe）能把 UI 线程的事件送回 JS | 要手写 C 头和绑定，只服务 Bun |
| napi-rs `.node` addon | 类型友好，Node / Bun 通吃 | Bun 的 N-API 实现要逐项验证（尤其线程安全回调）；单文件里怎么内嵌 `.node` 要实测 |

默认走 **C ABI + bun:ffi**：协议本来就只有命令和事件两条消息，用不着 napi 那套对象模型；napi-rs 留作以后兼容 Node / Electron 的路。

P4 已实测（Windows）：

- **单文件带原生库**：平台包里用 `import dllPath from "@nui/core-win32-x64/nui_ffi.dll" with { type: "file" }` 引入 DLL，`bun build --compile` 把它内嵌进 exe；运行时拿到的是 `B:/~BUN/root/...` 虚拟路径，`dlopen` 可直接打开，不落盘解压、不要 sidecar。
- **threadsafe `JSCallback`**：Rust 侧调用是异步入队，不阻塞 UI 线程；异常若逃出回调会直接杀掉 Bun，回调入口必须 try/catch；未 close 的回调不会吊住进程退出（全局单例事件汇一直留着，避免和排队中的回调抢生命周期）。
- **线程**：Rust UI 线程单独跑事件循环，Windows 下要开 `EventLoopBuilderExtWindows::with_any_thread(true)`；Bun 主线程留给 JS。
- **落地形态**：`nui-ffi` 只导出薄 C ABI（协议版本、设事件汇、建窗、发命令、拉事件、关停）；Rust 侧 `Bridge` 维护 TS 树镜像，Patch 落完重建 Element 树；事件走 threadsafe 回调敲门，JS 侧轮询拉攒批的消息。

P5 已落地（Windows 实机验证；macOS / Linux 未实机验证）：

- **主题体系**：TS 面 `theme.ts` 提供 `darkTheme` / `lightTheme` / `createTheme`（覆盖 token 深合并到 dark）/ `getTheme` / `setTheme`；组件构造时把当前主题 token 解析成具体颜色、字号、间距再走 v1 协议，协议不变。`mount({ theme })` 先设主题再首帧；`setTheme` 立即触发整棵树重渲染。Rust 面 `Theme::dark()` / `Theme::light()` 与 TS 同一套 token，`ButtonProps` / `InputProps` / `OverlayProps` 提供 `themed(&Theme)`，`Default` 对齐 dark。
- **无障碍**：接 `accesskit` + `accesskit_winit`。`Runtime` 把节点树映射为 AccessKit 树（Window / Group / GenericContainer / Label / Button / TextInput，物理像素 bounds，焦点节点），按钮/输入框暴露 Click / Focus / Blur / SetValue / ReplaceSelectedText；动作请求回到 Runtime 执行并触发重绘更新。Windows 上用 UI Automation 实测：角色、名称、值、bounds 正确；Invoke 按钮会驱动 TS 回调并刷新界面文字；输入框 SetValue / SetFocus 会更新 TS 模型、键入值与焦点所在节点。
- **devtools**：F12 切换内置检查器面板（叠在绘制指令末尾，不进节点树）；显示视口、缩放、节点数、浮层数、布局/帧耗时、绘制指令数、焦点、以及带逻辑坐标/焦点悬停标记/文本标签与字号的节点树。面板区域拦截指针，不会误点被盖住的控件；`Runtime::stats()` / `devtools_open()` / `set_devtools()` 可编程访问。
- **主题切换与缓存**：文本节点只改 `TextStyle`（例如字号）时会显式标脏 taffy 节点，否则布局会复用旧测量结果；已补回归测试。
- **平台现状**：本机只验证 Windows。Linux 代码路径没有平台专有分支（winit / wgpu / accesskit / arboard 均跨平台），但未实机跑过。macOS 仍受 Bun 主线程占用与 winit 主线程要求冲突限制：`nui-ffi` 在 macOS 上会直接拒绝建窗；TS 侧 `native.ts` 目前静态指向 `@nui/core-win32-x64` 的 DLL，macOS/Linux 平台包与入口切换尚未接入。
- **Solid 绑定**：`@nui/solid` 落地了 Solid 通用渲染器适配（小写内置标签 `view`/`text`/`button`/`input`/`scroll`/`overlay`、ref、Overlay anchor、响应式主题）、Bun JSX 插件、示例 `examples/ts-counter` 与 `just build-ts-solid` / `test-solid` / `run-ts-solid` / `pack-solid`；共享层抽到 `@nui/core` 的 `host.ts` / `spec.ts`，原有 `@nui/core` mini 运行时例子 `examples/ts-counter-no-tsx` 不回退，主题示例 `examples/ts-theme` 已迁到 `@nui/solid` 的 TSX 写法。现已升级到 Solid 2.0.6（`@solidjs/universal` 2.0.6 + `@solidjs/babel-plugin` 2.0.5）：ref 改为 Solid 2 标准的变量 ref / 回调 ref（移除 `createRef`），JSX 类型由 `@nui/solid/jsx-runtime` 提供，`inst.flush()` 会先同步 Solid 2 的事务队列再下发 `TreeOp`。

### L5 组件库与工具

- 设计系统（主题 token、完整组件）独立成包，不塞进内核。
- devtools：节点树检查器、性能面板、reload。
- CLI：新建、构建、打包。

## 4. 选型表

| 子系统 | 首选 | 备选 | 理由 / 代价 |
|---|---|---|---|
| 窗口 / 事件循环 | winit | 各平台自建 | 跨平台成熟、和 raw-window-handle 生态齐；细节控制力弱，绕不开的再补 |
| GPU | wgpu | vello（可选 2D 后端） | 后端覆盖 Vulkan/DX12/Metal/GL；2D 加速后端留 trait 缝 |
| 矢量绘制 | lyon 细分 + 简单形状走 SDF | vello | 成熟、依赖小；GPU 计算管线复杂，不先碰 |
| 文本整形 | cosmic-text | parley + swash | shaping / 换行 / 回退回退一体 |
| 布局 | taffy（只开 Flexbox 特性） | 自研 flex 引擎（taffy 当参考） | 只做 flex 的话 taffy 够且稳；自研留给性能或语义兜不住时 |
| 无障碍 | accesskit | 平台原生手写 | 跨平台 a11y 事实标准，winit 有适配 |
| 剪贴板 | arboard | 平台原生 | 够用 |
| 文件对话框 | rfd | — | 可选，不进内核 |
| JS 桥编码 | serde + postcard | msgpack | 小、快、Rust 原生 |
| 绑定方式 | C ABI cdylib + `bun:ffi` | napi-rs | 见 §3 L4；npm 按平台分包发二进制 |
| 打包 | `bun build --compile` | — | 单文件原生可执行 |
| 字体枚举 | fontdb | — | 和 cosmic-text 同生态 |

## 5. 线程与帧循环

- **UI 主线程**：事件循环 → 事件路由 → 组件更新 / reconcile → 布局 → 生成 DrawList → 提交 GPU。
- **渲染**：先在 UI 线程提交（wgpu 自己开会话），有瓶颈再拆渲染线程，不提前做。
- **JS 线程**：独立，只通过桥消息交互，不持有 Rust 树指针。
- **帧调度**：脏标记 + vsync；没脏不重绘；只有动画在跑才持续要帧。
- **主线程约束**：macOS 要求窗口和事件循环在主线程，而 Bun 的主线程被 JS 事件循环占着，这一冲突得单独 spike（可能要让 Rust 占主线程、JS 跑 worker 线程）。Windows / Linux 没这个限制，UI 线程单独开一个就行。

## 6. 仓库布局

```
nui/
  crates/
    nui-platform/    L0
    nui-gfx/         L1 渲染
    nui-text/        L1 文本
    nui-layout/      L2 布局
    nui-core/        L2 场景树、事件路由
    nui-widgets/     L3 组件与交互
    nui-bridge/      L4 协议（无宿主绑定）
    nui-ffi/         L4 C ABI 导出（bun:ffi 宿主）
    nui-napi/        L4 napi-rs 适配（备选，Node / Electron 用）
  npm/
    nui/             npm 包 @nui/core（TS 面 + 类型声明；平台二进制分包；内置 mini 运行时）
    solid/           npm 包 @nui/solid（Solid 绑定 + Bun JSX 插件）
  examples/
  docs/
```

## 7. 落地阶段

| 阶段 | 内容 | 验收 |
|---|---|---|
| P0 | winit 窗口 + wgpu 画矩形和文字 | 本机（Windows）出一个文字窗口 |
| P1 | 节点树、taffy 布局、命中测试、事件路由、基础控件 | 纯 Rust 写一个可点击的计数器 |
| P2 | reconcile、状态、焦点、滚动、Overlay | 组件树驱动，交互齐全 |
| P3 | 文本输入 + IME、文本选区编辑 | 中文输入法正常打中文 |
| P4 | 桥 + TS 面 npm 包 + bun:ffi 宿主 + `bun build --compile` | TS 写同一份计数器，编译成单个 exe 能跑 |
| P5 | accessibility、主题体系、devtools、mac/Linux 适配 | 对外可用版 |

## 8. 风险

1. **IME 与文本编辑**：候选窗定位、预编辑、平台差异，最容易被低估的一块，P3 单独排期。
2. **无障碍**：接入 accesskit 不难，但要让节点树语义正确得先在组件层设计好。
3. **跨语言桥性能**：只有回调过桥，量可控；要守住"布局/绘制不过桥"这条线。
4. **布局与文本测量**：flex 本身简单，难点在文本测量回调和增量缓存。
5. **字体与 HiDPI**：回退链、多屏缩放切换。
6. **通用库的 API 稳定性**：P1 之前 API 不对外，P2 开始冻结 Rust 面，P4 冻结协议。
7. **Bun 与原生宿主**：Windows 上单文件内嵌原生库、线程安全回调已实测可行；macOS 主线程冲突仍待解。

## 9. 待拍板

- macOS 上 Bun 主线程冲突怎么解（Rust 占主线程 + JS 跑 worker 线程，还是先只支持 Win / Linux）。
- 第一个平台先 Windows（本机调试方便），mac / Linux 放 P5。
- 仓库名、crate 命名、npm scope 是否就用 `nui` / `@nui`。
