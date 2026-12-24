use dui4_layout::{Align, Edges, Length};
use dui4_widgets::{
    button, color_to_u8, input, launch, text, view, ButtonProps, InputProps, Signal, Theme,
    ViewProps,
};

fn main() {
    let choice = Signal::new("light".to_string());
    let clicks = Signal::new(0usize);
    let name = Signal::new("dui4".to_string());

    launch("dui4 P5 · 主题 / 无障碍 / devtools", 960.0, 460.0, move || {
        let theme = match choice.get().as_str() {
            "dark" => Theme::dark(),
            "custom" => Theme {
                colors: dui4_widgets::ThemeColors {
                    background: [0.2, 0.12, 0.1, 1.0],
                    surface: [0.3, 0.2, 0.16, 1.0],
                    primary: [0.9, 0.32, 0.2, 1.0],
                    primary_text: [1.0, 1.0, 1.0, 1.0],
                    ..Theme::dark().colors
                },
                font: dui4_widgets::ThemeFont { button: 18.0, base: 17.0, ..Theme::dark().font },
                ..Theme::dark()
            },
            _ => Theme::light(),
        };
        let clicks_now = clicks.get();
        let name_now = name.get();
        let text_color = color_to_u8(theme.colors.text);
        let muted_color = color_to_u8(theme.colors.text_muted);
        let primary_text = color_to_u8(theme.colors.primary_text);

        let set_theme = |value: &'static str| {
            let sig = choice.clone();
            move || sig.set(value.to_string())
        };
        let inc = clicks.clone();
        let clear = name.clone();
        let change = name.clone();

        view(
            ViewProps::column()
                .padding(Edges::all(theme.space.xl))
                .gap(14.0)
                .background(theme.colors.background)
                .width(Length::Percent(1.0))
                .height(Length::Percent(1.0)),
            vec![
                text("dui4 P5 · 主题体系", theme.font.large + 4.0, text_color),
                text(
                    format!(
                        "当前主色按钮点击 {clicks_now} 次 · 名字：{name_now} · 字号 {}/{}",
                        theme.font.button, theme.font.base
                    ),
                    theme.font.base,
                    muted_color,
                ),
                view(
                    ViewProps::row().gap(10.0),
                    vec![
                        button(
                            ButtonProps::themed(&theme).on_press(move || inc.update(|n| *n += 1)),
                            text("默认主按钮 +1", theme.font.button, primary_text),
                        ),
                        button(
                            ButtonProps::themed(&theme).on_press(set_theme("dark")),
                            text("深色", theme.font.button, primary_text),
                        ),
                        button(
                            ButtonProps::themed(&theme).on_press(set_theme("light")),
                            text("浅色", theme.font.button, primary_text),
                        ),
                        button(
                            ButtonProps::themed(&theme).on_press(set_theme("custom")),
                            text("自定义", theme.font.button, primary_text),
                        ),
                    ],
                ),
                view(
                    ViewProps::row()
                        .gap(10.0)
                        .padding(Edges::all(12.0))
                        .align_items(Align::Center)
                        .background(theme.colors.surface),
                    vec![
                        input(
                            InputProps::themed(&theme)
                                .value(name_now.clone())
                                .placeholder("输入名字…")
                                .grow(1.0)
                                .on_change(move |v| change.set(v)),
                        ),
                        text("默认按钮", theme.font.small, muted_color),
                        button(
                            ButtonProps::themed(&theme).on_press(move || clear.set(String::new())),
                            text("清空", theme.font.button, primary_text),
                        ),
                    ],
                ),
                text(
                    "按 F12 打开 devtools 检查器 · AccessKit 已接入系统无障碍树",
                    theme.font.small,
                    muted_color,
                ),
            ],
        )
    });
}
