# Built-in Components

There are 6 built-in components in total, matching the 6 node kinds in the protocol: `view`, `text`, `button`, `input`, `scroll`, and `overlay`. In TSX, built-in tags are always lowercase and custom components are uppercase; the functional style of `@nui/core` still uses PascalCase names (`View`, `Text`, etc.). Both sides share the same props, and all higher-level components are assembled from them.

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

Props: `sizePx` (default `theme.font.base`), `color` (default `theme.colors.text`).

Only text children are allowed; dynamic fragments are merged into the single node's `content`. Bare text inside a `button` inherits the button's font size and color.

### button

Single-line button that is clickable and focusable, triggered by `onPress` or keyboard activation. Both the second argument in core and the children in Solid accept text or child nodes; bare text automatically gets the button style. Solid form `<button>...</button>`.

Props: `onPress`, `background`, `color`, `sizePx`, `padding`, `margin`, `width`, `justify`. Defaults come from the theme: `primary`, `primaryText`, `font.button`, `space.sm × space.lg`, with `justify = "center"`.

### input

Single-line text input. `value` is required and controlled; text editing, caret, selection, and IME are handled by the Rust side, and JS receives the value via `onChange(text)` and writes `value` back. Solid form `<input ... />`.

Props: `value`, `placeholder`, `onChange`, `onSubmit`, `placeholderColor`, `sizePx`, `color`, `background`, `caretColor`, `selectionColor`, `padding`, `margin`, `width`, `height`, `grow`. Defaults: `height = 38`, font `font.input`, padding `space.sm × space.md`.

### scroll

Vertical scrolling container; children are stacked vertically, clipped when overflowing, and scrollable. Solid form `<scroll>...</scroll>`.

Props: `width`, `height` (default 200), `grow`, `padding`, `gap`, `background`.

### overlay

Anchored overlay on an independent layer that does not occupy parent layout. `open` controls visibility; clicking outside or pressing Esc triggers `onDismiss`. Solid form `<overlay>...</overlay>`.

Props: `open`, `anchor`, `placement` (`"below"` / `"above"`, default `"below"`), `offset` (default 6), `onDismiss`, `background` (default `theme.colors.overlayBackground`; pass `null` for transparent), `padding` (default `theme.space.sm`), `gap` (default `theme.space.xs`), `width`. Solid's `anchor` accepts a node, node id, or getter; core accepts a `NodeRef`.
