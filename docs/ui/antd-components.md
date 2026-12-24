# Ant Design Component Checklist

`@dui4/ui` follows the Ant Design v6 **design language** (light/dark tokens, component anatomy, states) while rendering to dui4's built-in primitives. The goal is full coverage over time; this page is the working checklist and is updated whenever a component lands.

- `[x]` implemented and exported from `@dui4/ui`
- `[ ]` not implemented yet

## Summary

| Category | Done | Total |
|---|---|---|
| General | 2 | 4 |
| Layout | 3 | 6 |
| Navigation | 2 | 7 |
| Data Entry | 5 | 18 |
| Data Display | 3 | 20 |
| Feedback | 2 | 11 |
| Other | 0 | 4 |
| **Total** | **17** | **70** |

## Checklist

### General

- [x] Button — `Button` (types, sizes, danger, disabled, block, icon)
- [ ] FloatButton
- [ ] Icon
- [x] Typography — `Typography` (`Text`, `Title`, `Paragraph`, `Link`)

### Layout

- [x] Divider — `Divider`
- [x] Flex — `Flex`
- [ ] Layout
- [ ] Masonry
- [x] Space — `Space`
- [ ] Splitter

### Navigation

- [ ] Anchor
- [x] Breadcrumb — `Breadcrumb`
- [ ] Dropdown
- [ ] Menu
- [ ] Pagination
- [ ] Steps
- [x] Tabs — `Tabs`

### Data Entry

- [ ] AutoComplete
- [ ] Cascader
- [x] Checkbox — `Checkbox`
- [ ] ColorPicker
- [ ] DatePicker
- [ ] Form
- [x] Input — `Input`, `Input.TextArea`
- [ ] InputNumber
- [ ] Mentions
- [x] Radio — `Radio`, `Radio.Group`
- [ ] Rate
- [x] Select — `Select` (dropdown; opt-in virtualization with `virtual`)
- [ ] Slider
- [x] Switch — `Switch`
- [ ] TimePicker
- [ ] Transfer
- [ ] TreeSelect
- [ ] Upload

### Data Display

- [ ] Avatar
- [ ] Badge
- [ ] Calendar
- [x] Card — `Card`
- [ ] Carousel
- [ ] Collapse
- [ ] Descriptions
- [ ] Empty
- [ ] Image
- [ ] List
- [ ] Popover
- [ ] QRCode
- [ ] Segmented
- [x] Statistic — `Statistic`
- [ ] Table
- [x] Tag — `Tag`
- [ ] Timeline
- [ ] Tooltip
- [ ] Tour
- [ ] Tree

### Feedback

- [x] Alert — `Alert`
- [ ] Drawer
- [ ] Message
- [ ] Modal
- [ ] Notification
- [ ] Popconfirm
- [x] Progress — `Progress`
- [ ] Result
- [ ] Skeleton
- [ ] Spin
- [ ] Watermark

### Other

- [ ] Affix
- [ ] App
- [ ] ConfigProvider
- [ ] Util

## Icons and Assets

`@dui4/ui` keeps its monochrome component icons as raw 32×32 white PNG alpha masks under `npm/ui/src/assets/icons/` and imports them as ESM assets. The built package preserves those imports and ships the PNGs in `dist/assets/icons/`. When an app bundle is built with Bun, the imported icons are emitted as PNG files next to the JS bundle; `dui4-qjs` resolves relative `image` paths against the bundle directory in development and against the executable directory in packed apps, and `just pack` copies the sibling asset files next to the output executable. Consumers packaging apps outside these recipes must ship the emitted PNG files next to the executable; the icons are not embedded as base64 in JS.

## Theme Tokens

`@dui4/ui` exposes a reactive `AntdTheme` with Ant Design v6 light and dark palettes: brand, success, warning, error, info, and link colors (base/hover/active/bg/border/text), text and background hierarchy, fill and border tokens, typography sizes and line heights, control heights, `borderRadius` scale, and padding scale.

```tsx
import { antdTheme, setAntdTheme } from "@dui4/ui";

setAntdTheme("dark"); // switch palette; all components re-render
setAntdTheme("system"); // follow the OS light/dark appearance
setAntdTheme({ primary: "#1677ff" }); // override individual tokens
```

`createAntdTheme(mode, overrides)`, `lightAntdTheme`, and `darkAntdTheme` are exported for building custom token sets.

## Known Limitations

These are deliberate consequences of the current built-in primitive surface; each is revisited when the engine gains the capability:

- **Dashed border**: the protocol has no dash pattern, so `Button type="dashed"` renders a solid border with the default border geometry.
- **Input disabled**: the native input widget has no disabled state (it always accepts editing and fires callbacks), so `Input` and `Input.TextArea` intentionally do not expose `disabled` rather than faking it visually.
- **Hover text color**: button hover/active only changes background and border color; text color inherited from the button does not change on hover. Filled buttons keep their explicit label color.
- **No shadows or elevation**: `Card`, overlays, and dropdowns use `borderSecondary` outlines instead of `boxShadow`; overlays do not animate.
- **Static progress state**: `Progress status="active"` uses the standard bar color without a moving stripe because animations are not available yet.
- **No wrapping flex**: `Flex`/`Space` do not accept `wrap`; layouts in the gallery are sized to fit the window.
- **Overlay content**: dropdowns/popovers are composed from `<overlay>` with manual open state (see `Select`).
- **Deferred components**: Modal, Drawer, Message, Notification, Tooltip, Popover, Table, Form, DatePicker, and the rest of the unchecked list above need engine support (hover tracking on views, rounded image clipping, layers/positioning, keyboard focus model) before they can be built honestly.

## Adding a Component

1. Build it in `npm/ui/src/components/<Name>.tsx` using only dui4 built-in primitives (`view`, `text`, `button`, `input`, `scroll`, `overlay`, `image`).
2. Read tokens through `antdTheme()` inside reactive expressions so theme switches propagate.
3. Export the component and its prop types from `npm/ui/src/index.ts`.
4. Add rendering/behavior coverage in `npm/ui/test/ui.test.tsx`.
5. Add a page to `examples/ts-gallery/index.tsx` and tick the entry in this checklist.
6. Rebuild with `just build-ts-ui` and run `just test-ui`.
