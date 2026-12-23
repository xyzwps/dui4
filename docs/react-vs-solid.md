# 前端框架绑定选型：React vs Solid

> 状态：已决策（Solid 路线，已升级到 Solid 2.0.6）
> 日期：2026-12-23
> 范围：nui v0.0.1-alpha.1 的 TS 语言面绑定。Rust 核心、布局/绘制/输入、桥协议不在比较范围内。
> 相关文档：[架构文档](./architecture.md)

## 先给结论

1. **协议层不偏袒任何一家**。`TreeOp` 是增量变更协议，Solid 和 React 都能接；Solid 已经跑通，React 按 `react-reconciler` 的 mutation host config 推演可行，但还没写原型。
2. **Solid 的优势是贴合协议、适配面小、运行时轻**。signal 直接驱动节点属性更新，只把变化的节点翻成 `update`；官方 `universal` 渲染器只需要十来个回调；现有实现、测试、示例、单文件打包都已落地，并且已经迁到 Solid 2.0.6。
3. **React 的优势是生态、熟悉度和工具链**。大量状态/逻辑库和现成经验可用，Bun 原生就能编 TSX，不需要 Solid 编译器。但 `react-reconciler` 是实验性包，与 React 版本强绑定；适配器要额外处理 render/commit 分离、并发丢弃、StrictMode 和输入更新优先级；运行时和 JS 内存开销也更大。
4. **决定：主绑定选 Solid，并已直接升级到 Solid 2.0.6**。迁移后 6 个适配器测试、示例类型检查、单文件打包和启动冒烟都通过；1.x 仍可维护，但新项目没必要停在旧线。
5. **不要因为“现有 mini runtime 更像 React”就选 React**。mini runtime 是 hook-slot 整树重跑，React 绑定一行都用不上；Solid 绑定反而已经证明共享层可以复用。

### 一眼对比

| | Solid 路线 | React 路线 |
|---|---|---|
| 当前状态 | `@nui/solid` 已实现并升级到 Solid 2.0.6，测试/打包通过 | 未实现，按 `react-reconciler` 方案评估 |
| 适配面 | `@solidjs/universal` 约 10 个回调 + JSX 组件包装 | `react-reconciler` mutation host config，接口面大得多 |
| 更新路径 | signal 直接产出节点级 `TreeOp` | 组件重渲染 + Fiber diff，commit 阶段产出 host 变更 |
| JS 体积（合成入口实测） | Solid 1.9 约 14KB min / 5KB gzip；Solid 2.0 约 130KB / 46KB（当前绑定走 2.0） | React 19.3 + reconciler 0.34 约 271KB min / 81KB gzip |
| 工具链 | 需要 Solid 编译器 + Bun 插件适配 | Bun 原生 TSX，无需框架编译器 |
| 生态 | 较小 | 很大，但现成 UI 组件库大多不能直接用 |
| 版本风险 | 已升级并固定到 Solid 2.0.6，后续跟随 2.x，需回归 Bun/编译器适配 | reconciler 明确标注实验性，跟 React 版本强绑定 |
| 一句话 | 更贴协议、更轻，自己扛编译链和小生态 | 生态和熟悉度占优，适配器和版本维护更重 |

## 1. 先划清比较边界

一个框架绑定只负责 JS 侧到 Host 协议这一段：

```text
框架绑定（Solid / React / mini runtime）
    │  TreeOp + 回调 id
    ▼
@nui/core 的 host / spec / protocol / theme
    │  bun:ffi
    ▼
Rust L0-L3：布局、绘制、命中测试、滚动、文本输入、IME
```

两家共用的东西，不构成选型差异：

- `@nui/core` 的 `host.ts`（窗口会话、回调表、Patch 批送、关闭流程）、`spec.ts`（属性转换）、`protocol`（TreeOp）、`theme`（主题和默认 token）。
- Rust 侧的布局、绘制、输入、IME、滚动、命中测试。只有交互回调过桥。
- 单根树、以 anchor 定位的 Overlay 节点、`text` 节点的文本合并规则，以及输入框/IME 由 Rust 掌管这一事实。

真正要比的，是框架绑定层：

- 怎么把组件树变成节点树，怎么把状态变化变成 `TreeOp`。
- 属性转换、回调注册、ref、Overlay anchor、主题切换、卸载清理。
- JSX 编译、TS 类型、Bun 运行和单文件打包。
- 运行时体积、更新开销、测试方式、版本升级和长期维护成本。

nui 的约束也和 Web 框架不一样：没有 DOM/CSS，没有 SSR/水合，组件库得自己做；布局和绘制在 Rust，JS 侧主要是交互和状态。这些约束会同时削弱“React 生态里现成组件库”的价值，也会同时放大“适配器复杂度和 JS 运行时开销”的影响。

## 2. Solid 路线（已落地，已升级到 2.0）

### 2.1 现在是怎么接的

`@nui/solid` 用 `@solidjs/universal` 2.0.6 的 `createRenderer` 做自定义渲染器：

- JSX 由 `@solidjs/babel-plugin`（`generate: "universal", moduleName: "@nui/solid"`）配合 `@babel/preset-typescript` 编译，组件里写 `<View>`、`<Text>`、`<Button>`、`<Input>`、`<Scroll>`、`<Overlay>`；应用的 `tsconfig` 把 `jsxImportSource` 指向 `@nui/solid`，JSX 类型由包内 `./jsx-runtime` / `./jsx-dev-runtime` 提供。
- `js/solid/src/renderer.ts` 维护一棵 JS 侧镜像树 `SolidNode`，虚拟根 id 为 0；节点的结构变化直接进入 `pendingOps`，属性变化放进 `dirty`，在微任务里统一 flush 成 `TreeOp`。
- `<Text>` 下面的原始文本节点是 JS 侧虚拟片段，最终合并成单个 `text` 节点的 `content`，不下发子节点；`<Button>` 里的裸文本继承按钮样式。
- 必填属性（默认尺寸、颜色、字体、间距等）在 flush 时按当前主题补全成 wire，再用 `wireKey` 跳过无变化的 `update`。
- 回调按协议规则注册成 `nodeId * 4 + slot`，覆盖按钮、输入框、Overlay；`ref` 改为 Solid 2 标准的变量 ref / 回调 ref（移除不兼容的 `createRef`），Overlay 的 anchor 支持节点、id 或 getter。
- 主题切换时把所有已挂载节点标脏，重算默认 token。
- `js/solid/src/runtime.ts` 负责窗口 mount/close、Solid root 清理和错误兜底；`js/solid/src/plugin.ts` 是 Bun JSX 插件；`js/solid/scripts/pack.ts` 用编程式 `Bun.build({ plugins, conditions: ["browser"], compile })` 打单文件。
- Solid 2 的信号写入先进事务队列，`inst.flush()` 会先同步 `solid-js` 的 `flush()`，再批量下发待处理的 `TreeOp`；应用里的交互回调仍会在微任务内自动提交。

现有规模：适配器相关源码约 950 行（不含测试），测试 6 个用例 / 31 条断言。详见第 5 节的实测记录。

### 2.2 优势

- **协议契合度高**：Solid 的细粒度更新天然对应节点级 `TreeOp`。改一个文本只发一条 `text` 的 `update`；`For` 重排发 `move`；`Show` 切换发 `insert`/`remove`；不会为了一个字段重跑整棵树。
- **适配面小**：`@solidjs/universal` 的渲染器接口只有十来个方法，框架核心不用移植。`renderer.ts` 主要处理镜像树、文本合并、属性转 wire 和批量 flush，逻辑边界清楚。
- **运行时轻**：Solid 2.0 核心 + universal 的合成入口实测约 130KB min / 46KB gzip，仍小于 React + reconciler；没有虚拟 DOM 和 Fiber 树，JS 堆和 GC 压力小。
- **测试确定、好写**：用一个假的 sink 就能断言产出的 `TreeOp`、回调注册和释放，不需要窗口或 DOM；现有 6 个测试覆盖了插入、回调、文本合并、输入、重排/条件切换、主题、ref/Overlay anchor。
- **更新路径直**：signal 直接触发依赖它的渲染 effect，结构操作在微任务 flush；Solid 2 的写入先进入事务队列，提交后仍按依赖节点产出增量，不涉及 React 式组件重跑和并发丢弃，受控输入回写路径短且确定。
- **共享层已经验证可复用**：mini 运行时和 `@nui/solid` 共用 `host.ts` / `spec.ts` / `protocol` / `theme`，旧例子和测试没有回退。

### 2.3 代价和风险

- **生态小**：社区、第三方库、教程、招人都不如 React。TanStack 等有 Solid 适配，但选择和资料明显少。
- **编译链有门槛**：
  - 运行/测试 `.tsx` 要靠 Bun 插件 preload（`@solidjs/babel-plugin` + `@babel/preset-typescript`）；`bun build --compile` 命令行不读 bunfig 的 preload 插件，所以打包改走编程式 `Bun.build`。
  - Bun 默认按 `node` 条件解析 `solid-js` 会拿到无响应性的 server 构建，运行、测试、打包都必须带 `--conditions=browser`（Solid 2.0 仍如此）。这已经写进 justfile 和插件注释，但用户离开现成配方时容易踩。
  - Solid 2 不再从 `solid-js` 导出 JSX 类型，自定义渲染器包必须自己提供 `jsx-runtime` / `jsx-dev-runtime` 类型入口并让应用指向 `@nui/solid`。
  - `@nui/solid` 的插件子路径依赖 Babel 插件及 TS 预设，装包时会带一批编译期依赖；单文件 exe 不会运行它们，但安装体积和工具链复杂度还在。
- **Solid 组件模型需要学**：组件只执行一次，props 解构会丢响应性，signal 是可调用函数，条件/列表用 `Show`/`For`；熟悉 React 的人第一次写会不适应。Solid 2 还要求 ref 用变量或回调，信号写入后要等提交/刷新才读到新值。
- **通用渲染器是小众路径**：`Universal` 的用户量和测试覆盖不如 DOM 渲染器；Portal、Suspense 隐藏子树等特性依赖渲染器提供对应能力，nui 用不到就明确不支持，别指望所有 Solid 生态组件无缝工作。
- **Solid 2.0 的迁移已经做过**：当前绑定停在 2.0.6，迁移要点和实测结果见下一节。

### 2.4 版本与 Solid 2.0 迁移结果

截至 2026-12-23：

| 项目 | 当前版本 | 说明 |
|---|---|---|
| `solid-js` npm latest | 2.0.6 | Solid 2.0 已是默认安装版本，仓库已使用 |
| `solid-js` npm v1-latest | 1.9.21 | 1.x 仍在发补丁，不是停更状态 |
| `@solidjs/universal` | 2.0.6 | 2.0 的通用渲染器已拆成独立包 |
| 编译器 | `@solidjs/babel-plugin` 2.0.5 | 官方 Babel 集成；原生 `@solidjs/compiler` 2.0.5 未采用 |
| 仓库当前绑定 | solid-js 2.0.6 | `js/solid` 的 peer 为 `^2.0.6`，使用 `@solidjs/universal` 2.0.6 |

2.0 迁移实际改动：

- 包名从 `solid-js/universal` 换成 `@solidjs/universal`，编译器从 `babel-preset-solid` 换成 `@solidjs/babel-plugin`（仍需 `@babel/preset-typescript` 剥类型）。原生 `@solidjs/compiler` 实测不会剥离 `.tsx` 里的 TypeScript 类型，且 `syntax` 选项在当前版本报未知参数，因此没走这条线。
- `@nui/solid` 转发 Solid 2 universal 的 helper 与控制流组件（`For`/`Repeat`/`Show`/`Switch`/`Match`/`Errored`/`Loading`/`Reveal`）；`mergeProps` 对应 Solid 2 的 `merge`。
- 新增 `@nui/solid/jsx-runtime` 与 `jsx-dev-runtime` 类型入口，示例 `jsxImportSource` 改为 `@nui/solid`。
- `createRef()`/`NodeRef` 与 Solid 2 编译后的 ref 语义冲突，已移除；改用变量 ref 或回调 ref，Overlay anchor 支持节点、id 或 getter。
- `createElement` 支持静态 props；`createSentinel` 生成的标记节点不落到 nui 树；`inst.flush()` 先同步 Solid 2 事务队列。
- `buildWire` 读取主题用 `untrack(theme)` 取快照，避免在插入 effect 回调里直接读响应式值触发 `STRICT_READ_UNTRACKED`；主题切换仍由 `mount` 的主题监听统一标脏重建。
- 适配器主体无需重写：渲染器回调形状基本兼容，测试仍为 6 个用例 / 31 条断言，全部通过。

## 3. React 路线（未落地，按方案评估）

### 3.1 怎么接

React 没有官方通用的 `createRenderer`，自定义渲染器要走 `react-reconciler` 的 mutation host config（`supportsMutation: true`），自己实现 `createInstance`、`appendChild`、`commitUpdate` 等一整套回调，映射到 nui 的镜像树和 `TreeOp`：

| 阶段 / host config 回调 | 适配器要做的事 |
|---|---|
| `createInstance` / `createTextInstance` | 分配本地 id，建 JS 镜像节点，记录 type/props；**不**向 Rust 发操作，**不**注册回调 |
| `appendInitialChild` / `finalizeInitialChildren` | 只在 JS 侧拼初始镜像树；`finalizeInitialChildren` 返回 `false` 或按需返回 `true` 触发 `commitMount` |
| `appendChild` / `insertBefore` / `removeChild` | 提交结构变化，转成 `insert` / `move` / `remove`，经 Host 批送 |
| `commitUpdate` / `commitTextUpdate` | 属性/文本变化转 wire，比较 `wireKey` 后发 `update`；回调函数变了要更新回调表 |
| root 生命周期 | 虚拟根对应 id 0；`createContainer` / `updateContainer` / unmount 的签名跟随 React 版本，封装成 `mount()` / `close()` |
| 可选回调（`hideInstance`、Portal、`prepareForCommit` 等） | React 用到相关特性时会调用；支持就映射，不支持要明确声明，不能静默漏掉 |

几个会直接影响适配器设计的关键点：

- **render 阶段不能有外部副作用**。`react-reconciler` 的文档明确说 `createInstance` 在 render 阶段执行，实例可能创建后又被丢弃；并发渲染和 StrictMode 下更明显。因此节点 id 可以提前分配，但 Rust 操作和回调注册只能放到 commit 阶段，避免“幽灵节点”和回调泄漏。
- **文字要按 nui 规则合并**。可以用 `createTextInstance` 建原始文本片段再像 Solid 一样合并，也可以用 `shouldSetTextContent` 让 `text` 节点直接拿字符串；两种都比 Solid 多一层取舍，要统一 `<Text>`、`<Button>` 里裸文本的行为。
- **受控 `Input` 的同步性要专门处理**。Rust 发出文本变化回调，JS 更新状态后又把 `value` 写回 Rust。React 的原生回调不在 React DOM 事件系统里，状态更新默认走 React 调度；要明确更新优先级/同步刷新方式，并防止 IME 合成期间回写旧值或光标跳动。Solid 这条路径是同步 signal + 微任务 flush，确定性更强。
- **主题是外部 store**。nui 主题变化会影响所有默认 token，React 侧需要订阅主题并在变化时触发重新算 wire、标脏整棵树，类似 Solid 的 `markAllDirty()`；用 `useSyncExternalStore` 或独立订阅都可以，但要多写一层。
- **Overlay 不靠 `createPortal`**。nui 的 Overlay 是带 anchor 的树节点，不是独立根；React 里应该提供 `<Overlay>` 组件，而不是让用户用 `createPortal` 映射一个协议里不存在的多根世界。
- **JSX 和类型**：Bun 原生支持 React TSX，不需要自定义编译器；标签可以直接用小写 `view`/`text`（需要扩展 `JSX.IntrinsicElements`），也可以像 Solid 绑定一样提供 `View`/`Text` 等组件。ref 在 React 19 里作为普通 prop 传入，`getPublicInstance` 返回节点句柄即可。

### 3.2 优势

- **生态和熟悉度**：这是 React 最大的优势。状态管理、数据请求、表单逻辑、hooks 工具、测试和调试资料都多；团队里会 React 的人通常比会 Solid 的多，招人和交接更容易。纯逻辑/hooks 库大多不依赖 DOM，可以直接拿来用。
- **工具链更省事**：Bun 原生编 TSX，不需要 Babel/Solid 编译器，也没有 Solid 那套 `node` 条件拿到 server 构建、运行时要加 `--conditions=browser` 的坑（仍需原型确认 Bun 打包 + `react-reconciler` 的兼容性）。
- **有成熟先例**：Ink、react-three-fiber、react-pdf 等都用 `react-reconciler` 驱动非 DOM 树，说明 mutation host config 这条路走得通，遇到问题更容易搜到资料。
- **组件心智模型普及**：函数组件、hooks、状态更新触发重渲染，多数开发者不需要重新学一套响应式规则。

### 3.3 代价和风险

- **`react-reconciler` 是实验性包，版本强绑定**。npm README 原文就写着：API 不如 React、React Native、React DOM 稳定，不遵循常规版本号，host config 在版本间变化频繁。当前 `react-reconciler@0.34.0` 的 peer 是 `react@^19.3.0`，React 一升级就要跟着改适配器并回归测试；peer 范围注定很窄，用户不能随意升级 React。这是长期维护的最大不确定性。
- **适配器和生命周期明显更复杂**。Solid 只需实现十来个渲染回调；React 要处理 render/commit 两阶段、root 创建/更新/卸载、可选回调、StrictMode 开发期重复调用、并发渲染丢弃未提交实例、原生回调的更新优先级。出 bug 的地方通常不是“属性怎么转”，而是“什么时候能发操作、什么时候不能”。
- **运行时和更新成本更高**。每次状态变化先重跑组件、分配/对比 Fiber，再把变化的 host 属性交给适配器；虽然最终到 Rust 的 `TreeOp` 仍然只是变化的节点，但 JS 侧的 CPU、内存和 GC 都更重。合成入口实测 React + reconciler 约 271KB min / 81KB gzip，对比 Solid 1.9 约 14KB / 5KB。桌面单文件 exe 里这点下载体积不算大（当前示例 exe 约 123MB，大头是 Bun 运行时和原生库），但启动解析、JS 堆和复杂列表更新时的开销是真实存在的，需要按目标场景实测。
- **受控输入与 IME 是重点风险**。React 的自动批处理和并发调度可能让原生输入回调到状态回写之间多出调度步骤；如果适配器没有选对同步策略，快速输入或中文输入法合成时可能看到回写滞后、选区跳动。不是不能解决，但必须当成验收项，而不是写完 host config 再说。
- **“React 生态”里能直接捡的部分有限**。React 的 UI 组件库（Ant Design、MUI、Radix 等）都依赖 DOM；React Native 的组件库依赖 RN 的 host 组件，也不能直接跑在 nui 上。nui 还是得自己写组件库。真正能复用的是状态/逻辑库、hooks 和开发经验，不要高估成“换 React 就有一堆现成组件”。
- **测试和调试要自己搭**。React 19 已弃用 `react-test-renderer`，React Testing Library 依赖 DOM，都不能直接用；仍然可以像 Solid 一样用假 sink 测 `TreeOp`，但要额外处理 `act`/刷新、StrictMode 双调用和并发丢弃用例。React DevTools 可以尝试接入，但要额外适配且跟随版本；nui 本身已有 F12 devtools，这点优势有限。
- **Bun 兼容性还没实测**。`react-reconciler` 是 CJS 包，依赖 `scheduler`；理论上 Bun 能跑，但单文件 `--compile`、主线程事件循环和 native 回调交互都要做原型确认。

### 3.4 如果倾向 React，必须先验证的几件事

1. 最小 `@nui/react` 原型：用假 sink 跑通 mount/unmount、`Show`/列表重排、文本更新、回调、ref、Overlay anchor、主题切换。
2. 受控 `Input`：快速输入、删除、程序改值、IME 合成、提交回调，观察是否有回写延迟、重复值、光标或选区跳动。
3. 并发与 StrictMode：确认 render 阶段丢弃的实例不产生 Rust 操作、不泄漏回调；卸载/重新挂载的清理幂等。
4. 真实窗口烟测：Bun 运行 + `--compile` 单文件 exe，确认回调从 UI 线程回到 JS 后更新能正常到达 Rust。
5. 和 Solid 做同场景对比：长列表重排、高频计数、表单输入、主题切换的 JS 耗时、`TreeOp` 数量、内存占用，再决定是否接受 React 的开销。

## 4. 逐项对比

| 维度 | Solid 路线 | React 路线 |
|---|---|---|
| 协议契合 | 高。signal 直接对应节点属性 effect，天然增量 | 中高。mutation host config 能映射，但先经过组件重渲染和 Fiber diff |
| 适配器接口面 | `@solidjs/universal` 约 10 个方法 + JSX 组件包装 | `react-reconciler` host config 接口大，render/commit 两阶段和并发语义都要处理 |
| 更新粒度 | 节点级，不重跑组件函数 | 组件级重渲染，diff 后提交变化的 host 节点 |
| 运行时体积 | Solid 1.9 很小（约 14KB min / 5KB gzip）；Solid 2.0 实测变大（约 130KB / 46KB），当前绑定走 2.0，仍小于 React | React 19.3 + reconciler 0.34 约 271KB min / 81KB gzip |
| JS 内存/CPU | 低，无 Fiber 树 | 更高，有 Fiber 节点、调度和重渲染开销 |
| TSX 工具链 | 需要 `@solidjs/babel-plugin` + TS 预设 + Bun 插件；要处理 `--conditions=browser`、preload 和 `jsx-runtime` 类型入口 | Bun 原生 TSX，不需要框架编译器 |
| 单文件打包 | 已跑通（编程式 `Bun.build`） | 预期可行，仍需实测 `--compile` |
| 状态模型 | signal/memo/effect，组件只跑一次，写法和 React 不同 | hooks/useState/useEffect，开发者熟悉，组件会重渲染 |
| 逻辑生态 | 较小，但核心库和部分 TanStack 适配可用 | 大，状态/逻辑/hooks 库丰富 |
| UI 组件库 | 现成 DOM 组件库不能直接用，要自建 | 同样不能直接用 DOM/RN 组件库，不能把 AntD/MUI 当红利 |
| 测试 | fake sink 已用，6 个用例通过；Solid 2 写入需 flush 提交 | 同样可做 fake sink，但要处理 act/flush、StrictMode、并发丢弃 |
| DevTools | 依赖 nui 自己的 F12 devtools；Solid DevTools 生态小 | 可接 React DevTools，但需适配和版本维护；nui 已有 F12，收益有限 |
| 版本风险 | 已升级并固定到 Solid 2.0.6；后续跟随 2.x，需回归 Bun/编译器适配 | reconciler 明确标注实验性，与 React 版本强绑定，升级 React 要跟着改和测 |
| 长期维护 | 接口小、自己掌控；编译器/Bun 适配自己维护 | 接口大且随 React 变；社区大，资料和问题反馈更多 |
| 适合谁 | 在意性能/包体/协议贴合、愿意接受新的响应式心智模型 | 在意生态/团队熟悉度/招人、能接受版本绑定和更多维护成本 |

## 5. 实测与未验证

### 5.1 已实测（Solid 2.0.6 + 共享层）

- `just test-ts`：10 个通过，mini 运行时和 TS 协议编解码没有回退。
- `just test-solid`：6 个用例、31 条断言通过，覆盖初始插入与按钮回调、文本合并后单条 `update`、输入回调写回、`For` 重排 `move`、`Show` 插入/移除、主题切换更新默认色、ref 与 Overlay anchor 解析；ref 用例覆盖了 Solid 2 的变量 ref 与回调 ref。
- `just build-ts-solid` 和 `examples/ts-solid-counter` 的类型检查通过；`just pack-solid` 产出 `target/ts-solid-counter.exe`（约 124MB），带 `--conditions=browser` 运行示例和打包产物都做过启动冒烟（跑到超时退出，无崩溃）；加 `development` 条件运行时也不再输出 Solid 2 响应式诊断警告。
- 实测确认 Solid 2 下 Bun 仍必须带 `--conditions=browser`：不带时加载的是无响应性的 server 构建，信号写入不会驱动渲染 effect。
- 没有做真实的鼠标点击 GUI 自动化；交互正确性目前由适配器单测和 Rust 侧测试覆盖，完整界面点按还需要人工或后续加自动化。

合成入口体积测量（Bun 1.3.4，`bun build --minify`，仅用于看量级，不是应用 benchmark）：

| 组合 | 版本 | 原始大小 | gzip |
|---|---|---|---|
| React + react-reconciler | react 19.3.1 + react-reconciler 0.34.0 | 约 271KB | 约 81KB |
| Solid 1 + universal | solid-js 1.9.21 | 约 14KB | 约 5KB |
| Solid 2 + universal | solid-js 2.0.6 + @solidjs/universal 2.0.6 | 约 130KB | 约 46KB |

入口都只 import 最小 API（React 是 `createElement` + `Reconciler`；Solid 是 `createSignal` + `createRenderer`），不含应用代码。Solid 2 的体积比 1.9 大很多，可能与 2.0 响应式内核/打包条件有关；当前绑定已按 Solid 2 落地，可以后续在真实应用上再复测体积。

### 5.2 只做过资料核对，尚未实测

- **React 绑定原型**：host config 在 React 19.3 / `react-reconciler` 0.34 上的完整必填方法列表、`createContainer`/`updateContainer` 的具体用法、Bun 单文件打包、并发/StrictMode 行为、受控输入同步策略，全部还没有写代码验证。
- **React 性能**：没有在 nui 负载下测过 JS 耗时、内存和 `TreeOp` 数量；第 5.1 节的体积只是 bundle 大小，不代表运行时性能。
- **Solid 2.0 迁移的边界项**：已采用 `@solidjs/babel-plugin` 路线，原生 `@solidjs/compiler` 未接入；小写原生标签（`<view>` 等）的静态属性与 sentinel 路径已适配但未单独加测试；真实窗口里的主题切换未做自动化点按验证。
- **完整 GUI 交互与跨平台**：Windows 单窗口下的基础运行已验证；跨平台宿主、多窗口、复杂输入法场景没有覆盖。

## 6. 结论与后续

### 6.1 结论：Solid 做主绑定（已执行）

主绑定定为 **Solid**，并已完成到 Solid 2.0.6 的升级：

- 它的响应式模型和 `TreeOp` 增量协议是同一形状，适配器小、发的操作少、JS 开销低。
- `@nui/solid` 已经实现并验证过共享层，改用 React 等于把已验证的适配器换成一个接口更大、版本更脆的实验性 reconciler 适配。
- nui 是自绘 UI 库，Rust 负责布局和绘制，React 那些 DOM/组件库红利拿不到多少；React 最大的实际收益主要是开发者熟悉度和逻辑生态，而不是性能。

如果后续目标用户就是 React 开发者、需要最大化生态和招人，React 仍可按 3.4 的原型清单重新评估，但当前不维护第二套正式绑定。

### 6.2 什么情况下改选 React

出现下面任意两条，就值得重新审视是否增加 React 绑定：

- 主要用户/贡献者都是 React 开发者，或团队明确要求 React；学习 Solid 的成本会直接变成采用阻力。
- 你需要的逻辑生态（状态管理、数据请求、表单、图表逻辑等）主要只有 React 版本，且移植成本高。
- 你能接受每个 React 版本维护 `react-reconciler` 适配矩阵，并愿意把它写进项目维护计划。
- 3.4 的原型验证通过，尤其是受控输入、IME、并发/StrictMode 和高频更新性能没有不可接受的坑。

### 6.3 不建议的做法

- **不要同时上两个正式绑定**。共享层（`host` / `spec` / `protocol` / `theme`）已经让加第二个绑定在架构上可行，但维护两套组件 API、两套示例、两套测试和两条版本升级线，成本远高于现在。先让一个绑定稳定。
- **不要为了“以后都支持”而推迟收敛文档和示例**。可以保留扩展空间，但示例、文档和 issue 支持只能有一个主对象。
- **不要复用 mini runtime 去模拟 React**。mini runtime 的 hook-slot signal 只是内部小工具，React 绑定必须走自己的 reconciler 适配，两者没有兼容层可省。

### 6.4 后续建议

1. **补真实 GUI 交互验证**：在 Windows 窗口里点按按钮、输入、切换主题、开关 Overlay，覆盖 Solid 2 事务提交和微任务 flush 的完整链路。
2. **补小写原生标签用例**：如需对外支持 `<view>` 等原生标签，补静态属性、动态文本/sentinel 的测试。
3. **跟随 Solid 2.x 升级**：升级时重跑 `just build-ts-solid`、`test-solid`、示例类型检查、`pack-solid` 和启动冒烟；关注原生 `@solidjs/compiler` 何时能直接处理 TSX，再评估是否替换 Babel 插件。

## 7. 参考资料

- [Solid Releases（solid-js 2.0.6 / @solidjs/universal 2.0.6 / 1.9.21）](https://github.com/solidjs/solid/releases)
- [@solidjs/universal on npm](https://www.npmjs.com/package/@solidjs/universal)
- [react-reconciler on npm（含“experimental package”说明）](https://www.npmjs.com/package/react-reconciler)
- [React 自定义渲染器 host config 参考实现](https://github.com/facebook/react/blob/main/packages/react-reconciler/src/forks/ReactFiberConfig.custom.js)
- 仓库内实现：`js/solid/src/renderer.ts`、`js/solid/src/components.ts`、`js/solid/src/runtime.ts`、`js/solid/src/plugin.ts`、`js/nui/src/host.ts`、`js/nui/src/spec.ts`
