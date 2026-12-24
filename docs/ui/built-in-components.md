# Built-in Components

There are 7 built-in components in total, matching the 7 node kinds in the protocol: `view`, `text`, `button`, `input`, `scroll`, `overlay`, and `image`. In TSX, built-in tags are always lowercase and custom components are uppercase; the functional style of `@dui4/core` still uses PascalCase names (`View`, `Text`, etc.). Both sides share the same props, and all higher-level components are assembled from them.

## Props & Events Overview

Every built-in also accepts `ref` and `children`. Event signatures: `onPress()`, `onChange(text)`, `onSubmit(text)`, `onScroll(x, y)`, `onDismiss()`.

| Component | Role | Props | Events |
|---|---|---|---|
| `view` | Flex container | `direction`, `justify`, `align`, `gap`, `padding`, `margin`, `background`, `grow`, `width`, `height`, `radius`, `border`, `windowRole` | — |
| `text` | Plain text node | `fontSize`, `fontWeight`, `fontFamily`, `fontStyle`, `letterSpacing`, `textDecoration`, `lineHeight`, `color`, `wrap` | — |
| `button` | Clickable button | `background`, `hoverBackground`, `activeBackground`, `border`, `hoverBorder`, `activeBorder`, `radius`, `color`, `fontSize`, `justify`, `padding`, `margin`, `width`, `height`, `grow`, `windowRole` | `onPress` |
| `input` | Text input | `value`, `placeholder`, `placeholderColor`, `color`, `background`, `caretColor`, `selectionColor`, `fontSize`, `fontWeight`, `fontFamily`, `fontStyle`, `letterSpacing`, `textDecoration`, `wrap`, `border`, `focusBorder`, `radius`, `padding`, `margin`, `width`, `height`, `grow` | `onChange`, `onSubmit` |
| `scroll` | Vertical scroll container | `width`, `height`, `grow`, `padding`, `gap`, `background`, `radius`, `border` | `onScroll` |
| `overlay` | Anchored popup layer | `open`, `anchor`, `placement`, `offset`, `background`, `padding`, `gap`, `width`, `radius`, `border` | `onDismiss` |
| `image` | Image node | `src`, `width`, `height`, `fit` | — |

`windowRole` (`"drag"` / `"minimize"` / `"maximize"` / `"close"`) is supported on `view` and `button` for custom title bars: it maps the node onto native window controls, e.g. a `view` with `windowRole="drag"` moves the window and a `button` with `windowRole="close"` shows the OS close-button hover highlight while closing on click.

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
| `radius` | Number, default `0` (rounded corners drawn with a signed-distance fill; supported on `view`, `button`, `input`, `scroll`, `overlay`) |
| `border` | `{ width, color }` or `{ width, color, radius }` (supported on `view`, `button`, `input`, `scroll`, `overlay`) |
| Typography | `fontSize`, `fontWeight`, `fontFamily`, `fontStyle` (`"normal"` / `"italic"` / `"oblique"`), `letterSpacing` (px), `textDecoration` (`"underline"` / `"line-through"` / `"overline"`), `lineHeight` (px, `0` = automatic). Supported on `text` and `input`; `button` only takes `fontSize` and gets other typography from a `text` child |

Colors, font sizes, and spacing that are not explicitly passed come from the current theme and update when the theme changes. `ref` accepts a ref or getter in Solid, and a `createRef()` handle in core.

## Component List

### view

Flex container, can hold any child nodes; horizontal by default (`direction="row"`), pass `"column"` for vertical. Core form `View(...)`, Solid form `<view>...</view>`.

Props: `direction`, `justify`, `align`, `gap`, `padding`, `margin`, `background`, `grow`, `width`, `height`, `radius`, `border`, `windowRole`. Defaults: `gap = 0`, `background = null`, `width/height = "auto"`, `radius = 0`.

### text

Plain text node. Core form `Text(content, options)`, Solid form `<text>...</text>`.

Props: `fontSize` (default `theme.font.base`), `color` (default `theme.colors.text`), `wrap` (default `true`), `fontWeight` (default `400`), `fontFamily` (default `null` = sans-serif; generic families `serif`, `monospace`, `cursive`, `fantasy` or a system font name such as those from `listFonts()`), `fontStyle` (default `"normal"`), `letterSpacing` (px, default `0`), `textDecoration` (default none), `lineHeight` (explicit line height in px, default `0` = automatic). When `wrap` is `false`, the text stays on a single line and can overflow its container.

Only text children are allowed; dynamic fragments are merged into the single node's `content`. Bare text inside a `button` inherits only the button's `fontSize` and `color`, and defaults to `wrap = false`; pass `wrap={true}` explicitly to wrap it. Use a `<text>` child with its own typography props for other font styles.

### button

Single-line button that is clickable and focusable, triggered by `onPress` or keyboard activation. Both the second argument in core and the children in Solid accept text or child nodes; bare text automatically gets the button style. Solid form `<button>...</button>`.

Props: `onPress`, `background`, `hoverBackground`, `activeBackground`, `color`, `fontSize`, `padding`, `margin`, `width`, `height`, `grow`, `justify`, `radius`, `border`, `hoverBorder`, `activeBorder`, `windowRole`. `hoverBackground`/`activeBackground` override the fill while hovered or pressed; `hoverBorder`/`activeBorder` override the border color. Defaults come from the theme: `primary`, `primaryText`, `font.button`, `space.sm × space.lg`, with `justify = "center"`. Button content is clipped to the button bounds. Labels default to `wrap = false` (single line); wrap the label explicitly to allow multiple lines. For typography beyond `fontSize` and `color`, add a `<text>` child with its own font props.

### input

Text input. `value` is required and controlled; text editing, caret, selection, and IME are handled by the Rust side, and JS receives the value via `onChange(text)` and writes `value` back. Solid form `<input ... />`.

Props: `value`, `placeholder`, `onChange`, `onSubmit`, `wrap`, `placeholderColor`, `fontSize`, `fontWeight`, `fontFamily`, `fontStyle`, `letterSpacing`, `textDecoration`, `color`, `background`, `caretColor`, `selectionColor`, `padding`, `margin`, `width`, `height`, `grow`, `radius`, `border`, `focusBorder`. Defaults: `height = 38`, `wrap = false`, font `font.input`, padding `space.sm × space.md`. `border` stays when unfocused; `focusBorder` changes the border color while focused.

With `wrap = false` the input stays single-line: text and placeholder never wrap, long content scrolls horizontally, and Enter submits via `onSubmit`. With `wrap = true` it behaves like a textarea: text and placeholder wrap at the field width, newline input is preserved, the content scrolls vertically inside the field when it overflows, the caret and selection span multiple lines, and Home/End/Up/Down move within the wrapped text. Enter inserts a newline and Ctrl+Enter submits via `onSubmit`. Set an explicit `height` (or `grow`) to give the textarea room to show multiple lines; the default `height` remains a single-line field.

### scroll

Vertical scrolling container; children are stacked vertically, clipped when overflowing, and scrollable. Solid form `<scroll>...</scroll>`.

Props: `width`, `height` (default 200), `grow`, `padding`, `gap`, `background`, `radius`, `border`, `onScroll`. `onScroll(x, y)` fires after a wheel scroll changes the offset, with the clamped offset in logical pixels; use it to virtualize long content by rendering only the visible slice plus spacer `view`s. Without `onScroll`, scrolling stays entirely on the Rust side.

### overlay

Anchored overlay on an independent layer that does not occupy parent layout. `open` controls visibility; clicking outside or pressing Esc triggers `onDismiss`. Solid form `<overlay>...</overlay>`.

Props: `open`, `anchor`, `placement` (`"below"` / `"above"`, default `"below"`), `offset` (default 6), `onDismiss`, `background` (default `theme.colors.overlayBackground`; pass `null` for transparent), `padding` (default `theme.space.sm`), `gap` (default `theme.space.xs`), `width`. Solid's `anchor` accepts a node, node id, or getter; core accepts a `NodeRef`.

### image

Image node. `src` is a PNG or JPEG file path, or an inline PNG data URI (`data:image/png;base64,...`). Relative file paths resolve against the app's asset directory: the directory containing the JS bundle in development, or the executable's directory in a packed app. Core form `Image({ src, ... })`, Solid form `<image src="..." />`.

Props: `src` (required), `width`, `height` (default `"auto"`), `fit` (`"contain"` / `"cover"` / `"fill"`, default `"contain"`).

When bundling with Bun, image imports such as `import icon from "./icon.png"` are emitted as raw files next to the JS bundle and evaluate to relative paths; components such as `@dui4/ui` icons use this instead of embedding base64 in JS. The emitted asset files must be shipped with the app: `just pack` copies non-JS files next to the bundle into the executable's directory.

When `width` or `height` is `"auto"`, the intrinsic image pixels are used as the logical size (scaled by the display scale factor), and the other dimension follows the image aspect ratio. `"contain"` fits the whole image inside the box preserving aspect ratio, `"cover"` fills the box and crops overflow while preserving aspect ratio, and `"fill"` stretches the image to the box. A missing or undecodable image logs once to stderr and lays out at `0 × 0` without painting.
