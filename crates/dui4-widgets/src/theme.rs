//! Design tokens: colors, font sizes, spacing. The Rust side uses `Theme` + each widget's `themed` constructor;
//! the TS side maintains the same tokens in `npm/core/src/theme.ts`; the handshake protocol sends resolved concrete colors.

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ThemeColors {
    pub background: [f32; 4],
    pub surface: [f32; 4],
    pub surface_alt: [f32; 4],
    pub text: [f32; 4],
    pub text_muted: [f32; 4],
    pub primary: [f32; 4],
    pub primary_text: [f32; 4],
    pub input_background: [f32; 4],
    pub placeholder: [f32; 4],
    pub caret: [f32; 4],
    pub selection: [f32; 4],
    pub overlay_background: [f32; 4],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ThemeFont {
    pub small: f32,
    pub base: f32,
    pub button: f32,
    pub input: f32,
    pub large: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ThemeSpace {
    pub xs: f32,
    pub sm: f32,
    pub md: f32,
    pub lg: f32,
    pub xl: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Theme {
    pub colors: ThemeColors,
    pub font: ThemeFont,
    pub space: ThemeSpace,
}

impl Theme {
    pub const fn dark() -> Self {
        Self {
            colors: ThemeColors {
                background: [0.11, 0.11, 0.13, 1.0],
                surface: [0.15, 0.155, 0.185, 1.0],
                surface_alt: [0.24, 0.26, 0.33, 1.0],
                text: [235.0 / 255.0, 236.0 / 255.0, 244.0 / 255.0, 1.0],
                text_muted: [150.0 / 255.0, 156.0 / 255.0, 172.0 / 255.0, 1.0],
                primary: [0.25, 0.45, 0.9, 1.0],
                primary_text: [245.0 / 255.0, 245.0 / 255.0, 250.0 / 255.0, 1.0],
                input_background: [0.11, 0.115, 0.14, 1.0],
                placeholder: [120.0 / 255.0, 126.0 / 255.0, 142.0 / 255.0, 1.0],
                caret: [0.72, 0.83, 1.0, 1.0],
                selection: [0.3, 0.48, 0.9, 0.45],
                overlay_background: [0.17, 0.18, 0.22, 0.98],
            },
            font: ThemeFont { small: 13.0, base: 15.0, button: 16.0, input: 15.0, large: 22.0 },
            space: ThemeSpace { xs: 4.0, sm: 8.0, md: 10.0, lg: 16.0, xl: 24.0 },
        }
    }

    pub const fn light() -> Self {
        Self {
            colors: ThemeColors {
                background: [0.96, 0.965, 0.98, 1.0],
                surface: [1.0, 1.0, 1.0, 1.0],
                surface_alt: [0.9, 0.91, 0.94, 1.0],
                text: [0.09, 0.1, 0.13, 1.0],
                text_muted: [0.37, 0.4, 0.46, 1.0],
                primary: [0.2, 0.42, 0.88, 1.0],
                primary_text: [1.0, 1.0, 1.0, 1.0],
                input_background: [1.0, 1.0, 1.0, 1.0],
                placeholder: [0.52, 0.55, 0.61, 1.0],
                caret: [0.2, 0.42, 0.88, 1.0],
                selection: [0.2, 0.42, 0.88, 0.3],
                overlay_background: [1.0, 1.0, 1.0, 0.98],
            },
            font: ThemeFont { small: 13.0, base: 15.0, button: 16.0, input: 15.0, large: 22.0 },
            space: ThemeSpace { xs: 4.0, sm: 8.0, md: 10.0, lg: 16.0, xl: 24.0 },
        }
    }
}

impl Default for Theme {
    fn default() -> Self {
        Self::dark()
    }
}

/// Convert f32 colors (0..1) to u8 RGBA for text drawing.
pub fn color_to_u8(c: [f32; 4]) -> [u8; 4] {
    let ch = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    [ch(c[0]), ch(c[1]), ch(c[2]), ch(c[3])]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::element::{ButtonProps, InputProps, OverlayProps};
    use dui4_layout::Edges;

    #[test]
    fn dark_matches_legacy_defaults() {
        let t = Theme::dark();
        assert_eq!(color_to_u8(t.colors.text), [235, 236, 244, 255]);
        assert_eq!(color_to_u8(t.colors.placeholder), [120, 126, 142, 255]);
        assert_eq!(color_to_u8(t.colors.primary_text), [245, 245, 250, 255]);

        let b = ButtonProps::default();
        assert_eq!(b.background, [0.25, 0.45, 0.9, 1.0]);
        assert_eq!(b.color, [245, 245, 250, 255]);
        assert_eq!(b.font_size, 16.0);
        assert_eq!(b.padding, Edges::xy(16.0, 8.0));
        assert_eq!(b.justify, dui4_layout::Justify::Center);

        let i = InputProps::default();
        assert_eq!(i.font_size, 15.0);
        assert_eq!(i.color, [235, 236, 244, 255]);
        assert_eq!(i.placeholder_color, [120, 126, 142, 255]);
        assert_eq!(i.background, [0.11, 0.115, 0.14, 1.0]);
        assert_eq!(i.caret_color, [0.72, 0.83, 1.0, 1.0]);
        assert_eq!(i.selection_color, [0.3, 0.48, 0.9, 0.45]);
        assert_eq!(i.padding, Edges::xy(10.0, 8.0));
        assert_eq!(i.height, dui4_layout::Length::Px(38.0));

        let o = OverlayProps::default();
        assert_eq!(o.background, Some([0.17, 0.18, 0.22, 0.98]));
        assert_eq!(o.padding, Edges::all(8.0));
        assert_eq!(o.gap, 4.0);
    }

    #[test]
    fn themed_follows_theme_tokens() {
        let t = Theme::light();
        let b = ButtonProps::themed(&t);
        assert_eq!(b.background, t.colors.primary);
        assert_eq!(b.color, color_to_u8(t.colors.primary_text));
        let i = InputProps::themed(&t);
        assert_eq!(i.background, t.colors.input_background);
        assert_eq!(i.color, color_to_u8(t.colors.text));
        let o = OverlayProps::themed(&t);
        assert_eq!(o.background, Some(t.colors.overlay_background));
        assert_ne!(Theme::light(), Theme::dark());
    }
}
