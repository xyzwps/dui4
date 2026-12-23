# 内置组件

内置组件一共 6 个，正好对应协议里的 6 种节点：`view`、`text`、`button`、`input`、`scroll`、`overlay`。TSX 里内置标签一律小写，自定义组件用大写；`@nui/core` 的函数式写法仍用同名大驼峰（`View`、`Text` 等）。两边属性一致，上层组件全部拿它们拼。

## 通用属性

| 类型 | 写法 |
|---|---|
| 颜色 `Color` | `[r, g, b, a]`（每项 0~1）、`#rrggbb` / `#rgb` 十六进制字符串，或 Web 标准色名（`red`、`steelblue` 等，不区分大小写） |
| 尺寸 `width` / `height` | 数字（px）、`"auto"`、`"50%"` |
| 内外边距 `padding` / `margin` | 数字，或 `{ top, right, bottom, left }` |
| `direction` | `"row"`、`"row-reverse"`、`"column"`、`"column-reverse"`，默认 `"row"` |
| `justify` | `"start"`、`"end"`、`"center"`、`"space-between"`、`"space-around"`、`"space-evenly"`，默认 `"start"` |
| `align` | `"start"`、`"end"`、`"center"`、`"stretch"`，默认 `"stretch"` |
| `grow` | 数字，默认 `0` |

没显式传的颜色、字号、间距都从当前主题取，切主题会跟着变。`ref` 在 Solid 里传 ref 或 getter，在 core 里传 `createRef()` 的句柄。

## 组件列表

### view

flex 容器，能放任意子节点，默认横排（`direction="row"`），要竖排就传 `"column"`。core 写法 `View(...)`，Solid 写法 `<view>...</view>`。

属性：`direction`、`justify`、`align`、`gap`、`padding`、`margin`、`background`、`grow`、`width`、`height`。默认 `gap = 0`、`background = null`、`width/height = "auto"`。

### text

纯文本节点。core 写法 `Text(content, options)`，Solid 写法 `<text>...</text>`。

属性：`sizePx`（默认 `theme.font.base`）、`color`（默认 `theme.colors.text`）。

只能放文本子节点，动态片段会合并成一个节点的 `content`。放在 `button` 里的裸文本继承按钮的字号和颜色。

### button

单行按钮，可点击、可聚焦，触发 `onPress` 或键盘激活。core 的第二个参数和 Solid 的 children 都收文本或子节点，裸文本自动套按钮样式。Solid 写法 `<button>...</button>`。

属性：`onPress`、`background`、`color`、`sizePx`、`padding`、`margin`、`width`、`justify`。默认值从主题取：`primary`、`primaryText`、`font.button`、`space.sm × space.lg`，`justify = "center"`。

### input

单行文本输入框。`value` 必填，受控写法；文本编辑、光标、选区和 IME 由 Rust 侧管，JS 通过 `onChange(text)` 接值再把 `value` 写回。Solid 写法 `<input ... />`。

属性：`value`、`placeholder`、`onChange`、`onSubmit`、`placeholderColor`、`sizePx`、`color`、`background`、`caretColor`、`selectionColor`、`padding`、`margin`、`width`、`height`、`grow`。默认 `height = 38`，字号 `font.input`，内边距 `space.sm × space.md`。

### scroll

纵向滚动容器，子节点竖着排，超出裁剪并滚动。Solid 写法 `<scroll>...</scroll>`。

属性：`width`、`height`（默认 200）、`grow`、`padding`、`gap`、`background`。

### overlay

锚定浮层，独立图层，不占父级布局。`open` 控制显示；点外部或按 Esc 触发 `onDismiss`。Solid 写法 `<overlay>...</overlay>`。

属性：`open`、`anchor`、`placement`（`"below"` / `"above"`，默认 `"below"`）、`offset`（默认 6）、`onDismiss`、`background`（默认 `theme.colors.overlayBackground`，传 `null` 透明）、`padding`（默认 `theme.space.sm`）、`gap`（默认 `theme.space.xs`）、`width`。Solid 的 `anchor` 收节点、节点 id 或 getter；core 收 `NodeRef`。
