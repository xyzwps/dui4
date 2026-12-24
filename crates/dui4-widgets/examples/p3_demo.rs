use dui4_layout::{Align, Edges, Length};
use dui4_widgets::{
    button, input, launch, text, view, ButtonProps, Element, InputProps, Signal, ViewProps,
};

const BG: [f32; 4] = [0.10, 0.105, 0.125, 1.0];
const CARD: [f32; 4] = [0.15, 0.155, 0.185, 1.0];
const FIELD: [f32; 4] = [0.11, 0.115, 0.14, 1.0];
const PRIMARY: [u8; 4] = [235, 236, 244, 255];
const DIM: [u8; 4] = [150, 156, 172, 255];
const NEUTRAL: [f32; 4] = [0.24, 0.26, 0.33, 1.0];

fn hint(line: &str) -> Element {
    text(line, 14.0, PRIMARY)
}

fn main() {
    let name = Signal::new(String::new());
    let submitted = Signal::new(String::from("（尚未提交）"));
    let long_text = Signal::new(String::from(
        "这是一段比较长的初始文本，用来验证点击定位、选区高亮以及超出宽度时的横向滚动跟随光标。Tail marker 1234567890",
    ));

    launch("dui4 P3 · 文本输入与 IME", 960.0, 620.0, move || {
        let name_val = name.get();
        let submitted_val = submitted.get();
        let long_val = long_text.get();

        let change = name.clone();
        let submit = submitted.clone();
        let name_input = input(
            InputProps::default()
                .value(name_val.clone())
                .placeholder("输入点什么…（支持中文输入法）")
                .background(FIELD)
                .grow(1.0)
                .on_change(move |v| change.set(v))
                .on_submit(move |v| submit.set(v)),
        );

        let clear_sig = name.clone();
        let clear_btn = button(
            ButtonProps::default()
                .background(NEUTRAL)
                .on_press(move || clear_sig.set(String::new())),
            text("清空", 15.0, PRIMARY),
        );

        let first_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(12.0)
                .background(CARD),
            vec![
                text("受控输入（on_change → Signal）", 15.0, DIM),
                view(ViewProps::row().gap(10.0).align_items(Align::Center), vec![
                    name_input,
                    clear_btn,
                ]),
                text(format!("实时值：{}", name_val), 16.0, PRIMARY),
                text(format!("提交值：{}", submitted_val), 14.0, DIM),
            ],
        );

        let long_change = long_text.clone();
        let long_input = input(
            InputProps::default()
                .value(long_val)
                .background(FIELD)
                .width(Length::Px(420.0))
                .on_change(move |v| long_change.set(v)),
        );

        let second_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(12.0)
                .background(CARD),
            vec![
                text("长文本（横向滚动 + 选区）", 15.0, DIM),
                long_input,
                text("拖动鼠标或用 Shift+方向键选中一段文字，试试复制/剪切/粘贴。", 14.0, DIM),
            ],
        );

        let hints_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(8.0)
                .background(CARD),
            vec![
                text("编辑与输入法", 15.0, DIM),
                hint("←/→、Home/End：移动光标；Shift 扩展选区"),
                hint("Ctrl+A 全选，Ctrl+C/X/V 复制/剪切/粘贴"),
                hint("Backspace/Delete：删除；Enter：提交；Tab：切换焦点"),
                hint("中文 IME：拼音预编辑带下划线，候选窗跟随光标"),
            ],
        );

        view(
            ViewProps::column()
                .padding(Edges::all(24.0))
                .gap(16.0)
                .background(BG)
                .width(Length::Percent(1.0))
                .height(Length::Percent(1.0)),
            vec![
                view(
                    ViewProps::column().gap(4.0),
                    vec![
                        text("dui4 P3 · 文本输入与 IME", 28.0, PRIMARY),
                        text("TextEdit · 选区 · 剪贴板 · IME 预编辑", 14.0, DIM),
                    ],
                ),
                first_card,
                second_card,
                hints_card,
            ],
        )
    });
}
