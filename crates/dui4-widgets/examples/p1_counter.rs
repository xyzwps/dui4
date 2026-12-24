use dui4_layout::{Align, Edges, Justify, Length};
use dui4_widgets::{button, launch, text, view, ButtonProps, Signal, ViewProps};

fn main() {
    let count = Signal::new(0i32);
    launch("dui4 P1 · 计数器", 900.0, 520.0, move || {
        let n = count.get();
        let inc = count.clone();
        let reset = count.clone();
        view(
            ViewProps::column()
                .justify(Justify::Center)
                .align_items(Align::Center)
                .gap(18.0)
                .background([0.11, 0.11, 0.13, 1.0])
                .width(Length::Percent(1.0))
                .height(Length::Percent(1.0)),
            vec![
                text(format!("点击 {} 次", n), 22.0, [232, 232, 240, 255]),
                button(
                    ButtonProps::default()
                        .padding(Edges::xy(22.0, 12.0))
                        .on_press(move || inc.update(|v| *v += 1)),
                    text("点我 +1", 18.0, [245, 245, 250, 255]),
                ),
                button(
                    ButtonProps::default()
                        .background([0.24, 0.26, 0.33, 1.0])
                        .padding(Edges::xy(14.0, 8.0))
                        .on_press(move || reset.set(0)),
                    text("归零", 14.0, [220, 222, 232, 255]),
                ),
            ],
        )
    });
}
