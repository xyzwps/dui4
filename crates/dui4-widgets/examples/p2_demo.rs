use dui4_layout::{Align, Edges, Justify, Length};
use dui4_widgets::{
    button, launch, overlay, scroll, text, view, ButtonProps, Element, NodeRef, OverlayProps,
    Placement, ScrollProps, Signal, ViewProps,
};

const BG: [f32; 4] = [0.10, 0.105, 0.125, 1.0];
const CARD: [f32; 4] = [0.15, 0.155, 0.185, 1.0];
const PRIMARY: [u8; 4] = [235, 236, 244, 255];
const DIM: [u8; 4] = [150, 156, 172, 255];
const NEUTRAL: [f32; 4] = [0.24, 0.26, 0.33, 1.0];
const DANGER: [f32; 4] = [0.52, 0.22, 0.24, 1.0];

fn menu_item(
    label: &str,
    bg: [f32; 4],
    menu: &Signal<bool>,
    last: &Signal<String>,
) -> Element {
    let text_label = label.to_string();
    let action = label.to_string();
    let menu = menu.clone();
    let last = last.clone();
    button(
        ButtonProps::default()
            .background(bg)
            .width(Length::Percent(1.0))
            .justify(Justify::Start)
            .padding(Edges::xy(12.0, 8.0))
            .on_press(move || {
                last.set(action.clone());
                menu.set(false);
            }),
        text(text_label, 15.0, PRIMARY),
    )
}

fn main() {
    let count = Signal::new(0i32);
    let menu_open = Signal::new(false);
    let last_action = Signal::new(String::from("（无）"));
    let anchor = NodeRef::new();
    let anchor_for_view = anchor.clone();

    launch("dui4 P2 · 组件树驱动", 960.0, 680.0, move || {
        let n = count.get();
        let open = menu_open.get();
        let action_text = last_action.get();
        let anchor = anchor_for_view.clone();

        let inc_sig = count.clone();
        let inc = button(
            ButtonProps::default().on_press(move || inc_sig.update(|v| *v += 1)),
            text("+1", 16.0, [245, 245, 250, 255]),
        );
        let dec_sig = count.clone();
        let dec = button(
            ButtonProps::default()
                .background(NEUTRAL)
                .on_press(move || dec_sig.update(|v| *v -= 1)),
            text("-1", 16.0, PRIMARY),
        );
        let reset_sig = count.clone();
        let reset = button(
            ButtonProps::default()
                .background(NEUTRAL)
                .on_press(move || reset_sig.set(0)),
            text("归零", 16.0, PRIMARY),
        );
        let counter_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(12.0)
                .background(CARD),
            vec![
                text("计数器（Signal → reconcile）", 15.0, DIM),
                text(format!("点击 {} 次", n), 24.0, PRIMARY),
                view(ViewProps::row().gap(10.0), vec![inc, dec, reset]),
            ],
        );

        let toggle_sig = menu_open.clone();
        let toggle = button(
            ButtonProps::default()
                .background([0.20, 0.50, 0.36, 1.0])
                .on_press(move || toggle_sig.update(|v| *v = !*v)),
            text("打开菜单 ▾", 16.0, [245, 245, 250, 255]),
        )
        .attach(&anchor);

        let dismiss_sig = menu_open.clone();
        let menu_overlay = overlay(
            OverlayProps::default()
                .open(open)
                .anchor(&anchor)
                .placement(Placement::Below)
                .offset(8.0)
                .width(Length::Px(180.0))
                .background([0.19, 0.20, 0.25, 0.98])
                .gap(4.0)
                .on_dismiss(move || dismiss_sig.set(false)),
            vec![
                menu_item("复制", NEUTRAL, &menu_open, &last_action),
                menu_item("重命名", NEUTRAL, &menu_open, &last_action),
                menu_item("删除", DANGER, &menu_open, &last_action),
            ],
        );

        let menu_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(12.0)
                .background(CARD),
            vec![
                text("浮层（Overlay）", 15.0, DIM),
                toggle,
                text("点击外部或按 Esc 关闭", 13.0, DIM),
                menu_overlay,
            ],
        );

        let hints_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(8.0)
                .background(CARD),
            vec![
                text("交互", 15.0, DIM),
                text("Tab / Shift+Tab：切换焦点（蓝色描边）", 14.0, PRIMARY),
                text("Enter / 空格：触发焦点按钮", 14.0, PRIMARY),
                text("滚轮：滚动下方列表", 14.0, PRIMARY),
                text("Esc：关闭浮层", 14.0, PRIMARY),
            ],
        );

        let row = view(
            ViewProps::row().gap(16.0).align_items(Align::Start),
            vec![counter_card, menu_card, hints_card],
        );

        let items: Vec<Element> = (0..30)
            .map(|i| {
                let bg = if i % 2 == 0 {
                    [0.185, 0.195, 0.235, 1.0]
                } else {
                    [0.155, 0.165, 0.20, 1.0]
                };
                view(
                    ViewProps::row()
                        .padding(Edges::xy(12.0, 8.0))
                        .background(bg),
                    vec![text(
                        format!("列表项 {:02} —— 滚动容器里的行（裁剪 + 滚动条）", i + 1),
                        15.0,
                        PRIMARY,
                    )],
                )
                .key(format!("row-{i}"))
            })
            .collect();

        let scroll_card = view(
            ViewProps::column()
                .padding(Edges::all(18.0))
                .gap(10.0)
                .background(CARD),
            vec![
                text("滚动列表（Scroll）", 15.0, DIM),
                scroll(
                    ScrollProps::new()
                        .height(Length::Px(210.0))
                        .gap(6.0)
                        .padding(Edges::all(8.0))
                        .background([0.11, 0.115, 0.14, 1.0]),
                    items,
                ),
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
                        text("dui4 P2 · 组件树驱动", 28.0, PRIMARY),
                        text("reconcile · Signal · 焦点 · 滚动 · Overlay", 14.0, DIM),
                    ],
                ),
                row,
                scroll_card,
                text(format!("最近操作：{}", action_text), 14.0, DIM),
            ],
        )
    });
}
