# Built-in Components

There are 7 built-in components in total, matching the 7 node kinds in the protocol: `view`, `text`, `button`, `input`, `scroll`, `overlay`, and `image`. In TSX, built-in tags are always lowercase and custom components are uppercase; the functional style of `@nui/core` still uses PascalCase names (`View`, `Text`, etc.). Both sides share the same props, and all higher-level components are assembled from them.

## Common Props

| Type | Forms |
|---|---|
| Color `Color` | `[r, g, b, a]` (each item 0~1), `#rrggbb` / `#rgb` hex strings, or Web standard color names (`red`, `steelblue`, etc., case-insensitive) |
| Size `width` / `height` | Number (px), `"auto"`, `"50%"` |
| Padding / margin `padding` / `margin` | Number, or `{ top, right, bottom, left }` |
| `direction` | `"row"`, `"row-reverse"`, `"column"`, `"column-reverse"`, default `"row"` |
| `justify` | `"start"`, `"end"`, `"center"`, `"space-between"`, `"space-around"`, `"space-evenly"`, default `"start"` |
| `align` | `"start"`, `"end"`, `"center"`, `"stretch"`, default `"stretch"` |
| `grow` | Number, default `0` |

Colors, font sizes, and spacing that are not explicitly passed come from the current theme and update when the theme changes. `ref` accepts a ref or getter in Solid, and a `createRef()` handle in core.

## Component List

### view

Flex container, can hold any child nodes; horizontal by default (`direction="row"`), pass `"column"` for vertical. Core form `View(...)`, Solid form `<view>...</view>`.

Props: `direction`, `justify`, `align`, `gap`, `padding`, `margin`, `background`, `grow`, `width`, `height`. Defaults: `gap = 0`, `background = null`, `width/height = "auto"`.

### text

Plain text node. Core form `Text(content, options)`, Solid form `<text>...</text>`.

Props: `sizePx` (default `theme.font.base`), `color` (default `theme.colors.text`), `wrap` (default `true`). When `wrap` is `false`, the text stays on a single line and can overflow its container.

Only text children are allowed; dynamic fragments are merged into the single node's `content`. Bare text inside a `button` inherits the button's font size and color, and defaults to `wrap = false`; pass `wrap={true}` explicitly to wrap it.

### button

Single-line button that is clickable and focusable, triggered by `onPress` or keyboard activation. Both the second argument in core and the children in Solid accept text or child nodes; bare text automatically gets the button style. Solid form `<button>...</button>`.

Props: `onPress`, `background`, `color`, `sizePx`, `padding`, `margin`, `width`, `justify`. Defaults come from the theme: `primary`, `primaryText`, `font.button`, `space.sm × space.lg`, with `justify = "center"`. Button content is clipped to the button bounds. Labels default to `wrap = false` (single line); wrap the label explicitly to allow multiple lines.

### input

Text input. `value` is required and controlled; text editing, caret, selection, and IME are handled by the Rust side, and JS receives the value via `onChange(text)` and writes `value` back. Solid form `<input ... />`.

Props: `value`, `placeholder`, `onChange`, `onSubmit`, `wrap`, `placeholderColor`, `sizePx`, `color`, `background`, `caretColor`, `selectionColor`, `padding`, `margin`, `width`, `height`, `grow`. Defaults: `height = 38`, `wrap = false`, font `font.input`, padding `space.sm × space.md`.

With `wrap = false` the input stays single-line: text and placeholder never wrap, long content scrolls horizontally, and Enter submits via `onSubmit`. With `wrap = true` it behaves like a textarea: text and placeholder wrap at the field width, newline input is preserved, the content scrolls vertically inside the field when it overflows, the caret and selection span multiple lines, and Home/End/Up/Down move within the wrapped text. Enter inserts a newline and Ctrl+Enter submits via `onSubmit`. Set an explicit `height` (or `grow`) to give the textarea room to show multiple lines; the default `height` remains a single-line field.

### scroll

Vertical scrolling container; children are stacked vertically, clipped when overflowing, and scrollable. Solid form `<scroll>...</scroll>`.

Props: `width`, `height` (default 200), `grow`, `padding`, `gap`, `background`.

### overlay

Anchored overlay on an independent layer that does not occupy parent layout. `open` controls visibility; clicking outside or pressing Esc triggers `onDismiss`. Solid form `<overlay>...</overlay>`.

Props: `open`, `anchor`, `placement` (`"below"` / `"above"`, default `"below"`), `offset` (default 6), `onDismiss`, `background` (default `theme.colors.overlayBackground`; pass `null` for transparent), `padding` (default `theme.space.sm`), `gap` (default `theme.space.xs`), `width`. Solid's `anchor` accepts a node, node id, or getter; core accepts a `NodeRef`.

### image

Image node. `src` is a file path; PNG and JPEG files are supported. Core form `Image({ src, ... })`, Solid form `<image src="..." />`.

Props: `src` (required), `width`, `height` (default `"auto"`), `fit` (`"contain"` / `"cover"` / `"fill"`, default `"contain"`).

When `width` or `height` is `"auto"`, the intrinsic image pixels are used as the logical size (scaled by the display scale factor), and the other dimension follows the image aspect ratio. `"contain"` fits the whole image inside the box preserving aspect ratio, `"cover"` fills the box and crops overflow while preserving aspect ratio, and `"fill"` stretches the image to the box. A missing or undecodable image logs once to stderr and lays out at `0 × 0` without painting.
