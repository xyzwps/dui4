use dui4_bridge::*;
use dui4_widgets::Key;

// Byte-for-byte identical to the golden vectors in npm/core/test/codec.test.ts (locks the wire format across languages)
const PATCH_HEX: &str = "0d0100050001000000000003000000000000000000000000000000000000000000000000000000000000000000000000010000803e0000003f0000403f0000803f00000000010000c84200000080400000803f010000803e0000803e0000803e0000803f0000020101000102686900007041eceb6b3fedec6c3ff5f4743f0000803f019003000000000000000000000001020106e4bda0e5a5bd00007041eceb6b3fedec6c3ff5f4743f0000803f00d8040000a04101057365726966010000c03f0103020101000202";
const BATCH_HEX: &str = "0d000003000c010361626300040001";
const LAYOUT_HEX: &str = "0d01070000c03f000000400000f24100000041";
const THEME_BATCH_HEX: &str = "0d0000010201";
const SCROLL_BATCH_HEX: &str = "0d000001030c0000000000004042";
const ALL_NODES_HEX: &str = "0d010006000a00000000000300000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000410000803f010000003f0000003f0000003f0000803f0100000b010a00020000803e6666e63e6666663f0000803f019a99993e0000003f3333333f0000803f01cdcc4c3e9a99993ecdcccc3e0000803f00f6f5753ff6f5753ffbfa7a3f0000803f000080410000004100008041000000410000804100000000000000000000000000000000020000003f0101140119000000803f01cdcccc3ecdcccc3ecdcccc3e0000803f010000003f0000003f0000003f0000803f019a99993e9a99993e9a99993e0000803f00000040400000c03f01cdcccc3ecdcccc3ecdcccc3e0000803f0001cdcc4c3e9a99193f0000803f0000803f000000c04001000000420000803f0103000c010a01030176017000007041eceb6b3fedec6c3ff5f4743f0000803ff1f0f03efdfcfc3e8f8e0e3f0000803fae47e13d1f85eb3d295c0f3e0000803f000001295c0f3e9a99193eec51383e0000803fec51383fe17a543f0000803f0000803f9a99993e8fc2f53e6666663f6666e63e000000410000204100000041000020410000000000000000000000000000000000010000184200000000000115011600011a0000c0400000803f01cdcccc3ecdcccc3ecdcccc3e0000803f000001cdcccc3dcdcccc3e0000803f0000803f000080400000000001cdcccc3dcdcccc3e0000803f0000803f019a99993e0000003f6666663f0000803f0000f40301096d6f6e6f7370616365020000003f02000d010a0204000100004843000000000000000000000000000000000000000000008040010000003f0000003f0000003f0000803f000000410000803f01cdcccc3ecdcccc3ecdcccc3e0000803f0118000e010a030501010b010000c0400117017b142e3eec51383eae47613e48e17a3f000000410000004100000041000000410000804000000000410000803f01cdcccc3ecdcccc3ecdcccc3e0000803f000f010a040605612e706e6701000080420001";

fn text_node(s: &str) -> NodeKind {
    NodeKind::Text(TextSpec {
        content: s.to_string(),
        ..Default::default()
    })
}

fn button_node(cb: u32) -> NodeKind {
    NodeKind::Button(ButtonSpec {
        on_press: Some(cb),
        ..Default::default()
    })
}

fn input_node(change: u32, submit: u32) -> NodeKind {
    NodeKind::Input(InputSpec {
        on_change: Some(change),
        on_submit: Some(submit),
        ..Default::default()
    })
}

fn layout(out: &[Outgoing]) -> LayoutResult {
    match out.first() {
        Some(Outgoing::LayoutResult(r)) => r.clone(),
        other => panic!("expected LayoutResult, got {other:?}"),
    }
}

#[test]
fn protocol_version_prefix_and_roundtrip() {
    let cmd = Command::QueryLayout { node: 9 };
    let bytes = encode_command(&cmd);
    assert_eq!(bytes[0], PROTOCOL_VERSION as u8);
    assert_eq!(decode_command(&bytes).unwrap(), cmd);

    let mut bad = bytes.clone();
    bad[0] = PROTOCOL_VERSION as u8 + 1;
    assert!(decode_command(&bad).is_err());

    for cmd in [
        Command::WindowAction(WindowAction::Minimize),
        Command::WindowAction(WindowAction::ToggleMaximize),
        Command::WindowAction(WindowAction::Close),
    ] {
        assert_eq!(decode_command(&encode_command(&cmd)).unwrap(), cmd);
    }

    let msg = Outgoing::EventBatch(EventBatch {
        window: 0,
        events: vec![
            Event::Callback {
                id: 4,
                text: Some("你好".into()),
            },
            Event::ThemeChanged { dark: true },
            Event::Scroll {
                id: 9,
                x: 0.0,
                y: 48.0,
            },
            Event::WindowStateChanged { maximized: true },
        ],
    });
    let bytes = encode_outgoing(&msg);
    assert_eq!(decode_outgoing(&bytes).unwrap(), msg);
}

#[test]
fn bridge_scroll_reports_offset() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([300.0, 300.0]);

    let mut ops = vec![
        TreeOp::Insert {
            id: 1,
            parent: None,
            index: 0,
            node: NodeKind::View(ViewSpec {
                direction: Axis::Column,
                width: Dim::Px(200.0),
                height: Dim::Px(100.0),
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 2,
            parent: Some(1),
            index: 0,
            node: NodeKind::Scroll(ScrollSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(100.0),
                on_scroll: Some(80),
                ..Default::default()
            }),
        },
    ];
    for i in 0..4 {
        ops.push(TreeOp::Insert {
            id: 3 + i,
            parent: Some(2),
            index: i,
            node: NodeKind::View(ViewSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(40.0),
                ..Default::default()
            }),
        });
    }
    bridge.handle_command(&mut runtime, Command::Patch(Patch { window: 0, ops }));

    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    let pos = [rect.x + rect.w / 2.0, rect.y + rect.h / 2.0];
    runtime.wheel(pos, [0.0, -48.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 80,
            x: 0.0,
            y: 48.0,
        }]
    );
    runtime.wheel(pos, [0.0, -48.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 80,
            x: 0.0,
            y: 60.0,
        }]
    );
}

#[test]
fn bridge_scroll_reports_logical_offset_at_scale() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(2.0);
    runtime.set_viewport([600.0, 600.0]);

    let mut ops = vec![
        TreeOp::Insert {
            id: 1,
            parent: None,
            index: 0,
            node: NodeKind::View(ViewSpec {
                direction: Axis::Column,
                width: Dim::Px(200.0),
                height: Dim::Px(100.0),
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 2,
            parent: Some(1),
            index: 0,
            node: NodeKind::Scroll(ScrollSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(100.0),
                on_scroll: Some(82),
                ..Default::default()
            }),
        },
    ];
    for i in 0..4 {
        ops.push(TreeOp::Insert {
            id: 3 + i,
            parent: Some(2),
            index: i,
            node: NodeKind::View(ViewSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(60.0),
                ..Default::default()
            }),
        });
    }
    bridge.handle_command(&mut runtime, Command::Patch(Patch { window: 0, ops }));

    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    let pos = [rect.x + rect.w / 2.0, rect.y + rect.h / 2.0];
    runtime.wheel(pos, [0.0, -96.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 82,
            x: 0.0,
            y: 48.0,
        }]
    );
    runtime.wheel(pos, [0.0, -96.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 82,
            x: 0.0,
            y: 96.0,
        }]
    );
    runtime.wheel(pos, [0.0, -96.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 82,
            x: 0.0,
            y: 140.0,
        }]
    );
}

#[test]
fn bridge_overlay_scroll_reports_offset() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([300.0, 300.0]);

    let mut ops = vec![
        TreeOp::Insert {
            id: 1,
            parent: None,
            index: 0,
            node: NodeKind::View(ViewSpec {
                direction: Axis::Column,
                width: Dim::Px(300.0),
                height: Dim::Px(300.0),
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 2,
            parent: Some(1),
            index: 0,
            node: NodeKind::Overlay(OverlaySpec {
                open: false,
                width: Dim::Px(220.0),
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 3,
            parent: Some(2),
            index: 0,
            node: NodeKind::Scroll(ScrollSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(100.0),
                on_scroll: Some(81),
                ..Default::default()
            }),
        },
    ];
    for i in 0..4 {
        ops.push(TreeOp::Insert {
            id: 4 + i,
            parent: Some(3),
            index: i,
            node: NodeKind::View(ViewSpec {
                width: Dim::Px(200.0),
                height: Dim::Px(40.0),
                ..Default::default()
            }),
        });
    }
    bridge.handle_command(&mut runtime, Command::Patch(Patch { window: 0, ops }));

    let open = vec![TreeOp::Update {
        id: 2,
        node: NodeKind::Overlay(OverlaySpec {
            open: true,
            width: Dim::Px(220.0),
            ..Default::default()
        }),
    }];
    bridge.handle_command(&mut runtime, Command::Patch(Patch { window: 0, ops: open }));

    runtime.wheel([100.0, 60.0], [0.0, -48.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Scroll {
            id: 81,
            x: 0.0,
            y: 48.0,
        }]
    );
}

#[test]
fn bridge_emits_theme_changed_event() {
    let bridge = Bridge::new();
    bridge.theme_changed(true);
    bridge.theme_changed(false);
    assert_eq!(
        bridge.take_events(),
        vec![
            Event::ThemeChanged { dark: true },
            Event::ThemeChanged { dark: false },
        ]
    );
}

#[test]
fn bridge_emits_window_state_changed_event() {
    let bridge = Bridge::new();
    bridge.window_state_changed(true);
    bridge.window_state_changed(false);
    assert_eq!(
        bridge.take_events(),
        vec![
            Event::WindowStateChanged { maximized: true },
            Event::WindowStateChanged { maximized: false },
        ]
    );
}

#[test]
fn bridge_window_roles_and_actions() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([400.0, 200.0]);
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![
                TreeOp::Insert {
                    id: 1,
                    parent: None,
                    index: 0,
                    node: NodeKind::View(ViewSpec {
                        width: Dim::Px(400.0),
                        height: Dim::Px(100.0),
                        window_role: Some(WindowRole::Drag),
                        ..Default::default()
                    }),
                },
                TreeOp::Insert {
                    id: 2,
                    parent: Some(1),
                    index: 0,
                    node: NodeKind::Button(ButtonSpec {
                        width: Dim::Px(46.0),
                        height: Dim::Px(32.0),
                        window_role: Some(WindowRole::Close),
                        ..Default::default()
                    }),
                },
            ],
        }),
    );

    let regions = runtime.window_hit_regions().to_vec();
    assert_eq!(regions.len(), 2);
    assert_eq!(regions[0].role, dui4_widgets::WindowRole::Drag);
    assert_eq!(regions[1].role, dui4_widgets::WindowRole::Close);

    runtime.pointer_down([200.0, 50.0]);
    assert_eq!(
        runtime.take_window_actions(),
        vec![dui4_widgets::WindowAction::Drag]
    );

    bridge.handle_command(
        &mut runtime,
        Command::WindowAction(WindowAction::ToggleMaximize),
    );
    assert_eq!(
        runtime.take_window_actions(),
        vec![dui4_widgets::WindowAction::ToggleMaximize]
    );
}

#[test]
fn bridge_click_input_patch() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([400.0, 300.0]);

    let ops = vec![
        TreeOp::Insert {
            id: 1,
            parent: None,
            index: 0,
            node: NodeKind::View(ViewSpec {
                direction: Axis::Column,
                padding: Insets {
                    top: 10.0,
                    right: 10.0,
                    bottom: 10.0,
                    left: 10.0,
                },
                gap: 8.0,
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 2,
            parent: Some(1),
            index: 0,
            node: text_node("hi"),
        },
        TreeOp::Insert {
            id: 3,
            parent: Some(1),
            index: 1,
            node: button_node(40),
        },
        TreeOp::Insert {
            id: 4,
            parent: Some(3),
            index: 0,
            node: text_node("add"),
        },
        TreeOp::Insert {
            id: 5,
            parent: Some(1),
            index: 2,
            node: input_node(41, 42),
        },
    ];
    let out = bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch { window: 0, ops }),
    );
    assert!(out.is_empty());

    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 3 }));
    assert_eq!(rect.node, 3);
    assert!(rect.w > 0.0 && rect.h > 0.0);
    let (bx, by) = (rect.x + rect.w / 2.0, rect.y + rect.h / 2.0);
    runtime.pointer_move([bx, by]);
    runtime.pointer_down([bx, by]);
    runtime.pointer_up([bx, by]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback {
            id: 40,
            text: None
        }]
    );

    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 5 }));
    let (ix, iy) = (rect.x + 20.0, rect.y + rect.h / 2.0);
    runtime.pointer_down([ix, iy]);
    runtime.pointer_up([ix, iy]);
    runtime.text_input("abc");
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback {
            id: 41,
            text: Some("abc".into())
        }]
    );
    // Controlled write-back: after receiving on_change, TS updates value to "abc"
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Update {
                id: 5,
                node: NodeKind::Input(InputSpec {
                    value: "abc".into(),
                    on_change: Some(41),
                    on_submit: Some(42),
                    ..Default::default()
                }),
            }],
        }),
    );
    runtime.key_down(Key::Enter, Default::default());
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback {
            id: 42,
            text: Some("abc".into())
        }]
    );

    // Controlled write-back: Update passes the same value, edit state is preserved
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Update {
                id: 5,
                node: NodeKind::Input(InputSpec {
                    value: "abc".into(),
                    on_change: Some(41),
                    on_submit: Some(42),
                    ..Default::default()
                }),
            }],
        }),
    );
    runtime.sync();
    runtime.text_input("d");
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback {
            id: 41,
            text: Some("abcd".into())
        }]
    );

    // Focus / Blur commands
    assert!(bridge.node_id(3).is_some());
    assert!(bridge
        .handle_command(&mut runtime, Command::Focus { node: 3 })
        .is_empty());
    runtime.sync();
    runtime.key_down(Key::Space, Default::default());
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback {
            id: 40,
            text: None
        }]
    );
    bridge.handle_command(&mut runtime, Command::Blur { node: 3 });

    // Syncing after removing the whole node must not panic, and layout lookup yields nothing
    runtime.sync();
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Remove { id: 5 }],
        }),
    );
    runtime.sync();
    let out = bridge.handle_command(&mut runtime, Command::QueryLayout { node: 5 });
    assert!(out.is_empty());
}

#[test]
fn bridge_hover_focus_state_callbacks() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([400.0, 300.0]);

    let ops = vec![
        TreeOp::Insert {
            id: 1,
            parent: None,
            index: 0,
            node: NodeKind::View(ViewSpec {
                direction: Axis::Column,
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 2,
            parent: Some(1),
            index: 0,
            node: NodeKind::Button(ButtonSpec {
                on_press: Some(40),
                on_hover: Some(41),
                on_focus: Some(42),
                width: Dim::Px(120.0),
                height: Dim::Px(40.0),
                ..Default::default()
            }),
        },
        TreeOp::Insert {
            id: 3,
            parent: Some(2),
            index: 0,
            node: text_node("go"),
        },
        TreeOp::Insert {
            id: 4,
            parent: Some(1),
            index: 1,
            node: NodeKind::Input(InputSpec {
                on_hover: Some(43),
                on_focus: Some(44),
                width: Dim::Px(120.0),
                ..Default::default()
            }),
        },
    ];
    bridge.handle_command(&mut runtime, Command::Patch(Patch { window: 0, ops }));

    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    let bpos = [rect.x + rect.w / 2.0, rect.y + rect.h / 2.0];

    runtime.pointer_move(bpos);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback { id: 41, text: Some("1".into()) }]
    );

    runtime.pointer_down(bpos);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback { id: 42, text: Some("1".into()) }]
    );
    runtime.pointer_up(bpos);
    assert_eq!(bridge.take_events(), vec![Event::Callback { id: 40, text: None }]);

    let irect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 4 }));
    let ipos = [irect.x + 20.0, irect.y + irect.h / 2.0];
    runtime.pointer_move(ipos);
    assert_eq!(
        bridge.take_events(),
        vec![
            Event::Callback { id: 41, text: Some("0".into()) },
            Event::Callback { id: 43, text: Some("1".into()) },
        ]
    );

    runtime.pointer_down(ipos);
    assert_eq!(
        bridge.take_events(),
        vec![
            Event::Callback { id: 42, text: Some("0".into()) },
            Event::Callback { id: 44, text: Some("1".into()) },
        ]
    );

    runtime.pointer_move([395.0, 295.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback { id: 43, text: Some("0".into()) }]
    );
    runtime.pointer_down([395.0, 295.0]);
    assert_eq!(
        bridge.take_events(),
        vec![Event::Callback { id: 44, text: Some("0".into()) }]
    );
}

#[test]
fn bridge_move_and_remove_reflow() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([400.0, 200.0]);

    let box_node = |w: f32| {
        NodeKind::View(ViewSpec {
            width: Dim::Px(w),
            height: Dim::Px(20.0),
            ..Default::default()
        })
    };
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![
                TreeOp::Insert {
                    id: 1,
                    parent: None,
                    index: 0,
                    node: NodeKind::View(ViewSpec::default()),
                },
                TreeOp::Insert {
                    id: 2,
                    parent: Some(1),
                    index: 0,
                    node: box_node(40.0),
                },
                TreeOp::Insert {
                    id: 3,
                    parent: Some(1),
                    index: 0,
                    node: box_node(60.0),
                },
            ],
        }),
    );
    // The second Insert is inserted at index 0, so the order is [3, 2]
    let r2 = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    assert_eq!(r2.x, 60.0);
    let r3 = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 3 }));
    assert_eq!(r3.x, 0.0);

    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Move {
                id: 2,
                parent: Some(1),
                index: 0,
            }],
        }),
    );
    let r2 = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    assert_eq!(r2.x, 0.0);
    let r3 = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 3 }));
    assert_eq!(r3.x, 40.0);

    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Remove { id: 2 }],
        }),
    );
    let r3 = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 3 }));
    assert_eq!(r3.x, 0.0);
}

#[test]
fn bridge_image_layout() {
    let bridge = Bridge::new();
    let mut runtime = bridge.runtime();
    runtime.set_scale(1.0);
    runtime.set_viewport([400.0, 300.0]);
    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![
                TreeOp::Insert {
                    id: 1,
                    parent: None,
                    index: 0,
                    node: NodeKind::View(ViewSpec {
                        direction: Axis::Column,
                        ..Default::default()
                    }),
                },
                TreeOp::Insert {
                    id: 2,
                    parent: Some(1),
                    index: 0,
                    node: NodeKind::Image(ImageSpec {
                        src: "missing.png".into(),
                        width: Dim::Px(40.0),
                        height: Dim::Px(30.0),
                        fit: ImageFit::Fill,
                    }),
                },
            ],
        }),
    );
    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    assert_eq!((rect.w, rect.h), (40.0, 30.0));

    bridge.handle_command(
        &mut runtime,
        Command::Patch(Patch {
            window: 0,
            ops: vec![TreeOp::Update {
                id: 2,
                node: NodeKind::Image(ImageSpec {
                    src: "missing.png".into(),
                    width: Dim::Px(50.0),
                    height: Dim::Px(20.0),
                    fit: ImageFit::Contain,
                }),
            }],
        }),
    );
    let rect = layout(&bridge.handle_command(&mut runtime, Command::QueryLayout { node: 2 }));
    assert_eq!((rect.w, rect.h), (50.0, 20.0));
}

#[test]
fn protocol_golden_hex() {
    let patch = Command::Patch(Patch {
        window: 0,
        ops: vec![
            TreeOp::Insert {
                id: 1,
                parent: None,
                index: 0,
                node: NodeKind::View(ViewSpec {
                    background: Some(Rgba::new(0.25, 0.5, 0.75, 1.0)),
                    width: Dim::Px(100.0),
                    radius: 4.0,
                    border_width: 1.0,
                    border_color: Some(Rgba::new(0.25, 0.25, 0.25, 1.0)),
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 2,
                parent: Some(1),
                index: 0,
                node: text_node("hi"),
            },
            TreeOp::Update {
                id: 2,
                node: NodeKind::Text(TextSpec {
                    content: "你好".into(),
                    wrap: false,
                    font_weight: 600,
                    line_height: 20.0,
                    font_family: Some("serif".into()),
                    font_style: FontStyle::Italic,
                    letter_spacing: 1.5,
                    text_decoration: TextDecoration::Underline,
                    ..Default::default()
                }),
            },
            TreeOp::Move {
                id: 2,
                parent: Some(1),
                index: 0,
            },
            TreeOp::Remove { id: 2 },
        ],
    });
    let patch_hex: String = encode_command(&patch)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let all = Command::Patch(Patch {
        window: 0,
        ops: vec![
            TreeOp::Insert {
                id: 10,
                parent: None,
                index: 0,
                node: NodeKind::View(ViewSpec {
                    radius: 8.0,
                    border_width: 1.0,
                    border_color: Some(Rgba::new(0.5, 0.5, 0.5, 1.0)),
                    window_role: Some(WindowRole::Drag),
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 11,
                parent: Some(10),
                index: 0,
                node: NodeKind::Button(ButtonSpec {
                    on_press: Some(20),
                    on_hover: Some(25),
                    background: ColorStates {
                        normal: Rgba::new(0.25, 0.45, 0.9, 1.0),
                        hover: Some(Rgba::new(0.3, 0.5, 0.7, 1.0)),
                        active: Some(Rgba::new(0.2, 0.3, 0.4, 1.0)),
                        focus: None,
                    },
                    justify: MainAlign::End,
                    width: Dim::Percent(0.5),
                    border_width: 1.0,
                    border_color: Some(ColorStates {
                        normal: Rgba::new(0.4, 0.4, 0.4, 1.0),
                        hover: Some(Rgba::new(0.5, 0.5, 0.5, 1.0)),
                        active: Some(Rgba::new(0.3, 0.3, 0.3, 1.0)),
                        focus: None,
                    }),
                    ring_width: 3.0,
                    ring_offset: 1.5,
                    ring_color: Some(ColorStates {
                        normal: Rgba::new(0.4, 0.4, 0.4, 1.0),
                        hover: None,
                        active: Some(Rgba::new(0.2, 0.6, 1.0, 1.0)),
                        focus: None,
                    }),
                    radius: 6.0,
                    height: Dim::Px(32.0),
                    grow: 1.0,
                    window_role: Some(WindowRole::Close),
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 12,
                parent: Some(10),
                index: 1,
                node: NodeKind::Input(InputSpec {
                    value: "v".into(),
                    placeholder: "p".into(),
                    on_change: Some(21),
                    on_submit: Some(22),
                    on_focus: Some(26),
                    background: ColorStates {
                        normal: Rgba::new(0.11, 0.115, 0.14, 1.0),
                        hover: None,
                        active: None,
                        focus: Some(Rgba::new(0.14, 0.15, 0.18, 1.0)),
                    },
                    radius: 6.0,
                    border_width: 1.0,
                    border_color: Some(ColorStates {
                        normal: Rgba::new(0.4, 0.4, 0.4, 1.0),
                        hover: None,
                        active: None,
                        focus: Some(Rgba::new(0.1, 0.4, 1.0, 1.0)),
                    }),
                    ring_width: 4.0,
                    ring_offset: 0.0,
                    ring_color: Some(ColorStates {
                        normal: Rgba::new(0.1, 0.4, 1.0, 1.0),
                        hover: Some(Rgba::new(0.3, 0.5, 0.9, 1.0)),
                        active: None,
                        focus: None,
                    }),
                    font_weight: 500,
                    font_family: Some("monospace".into()),
                    font_style: FontStyle::Oblique,
                    letter_spacing: 0.5,
                    text_decoration: TextDecoration::LineThrough,
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 13,
                parent: Some(10),
                index: 2,
                node: NodeKind::Scroll(ScrollSpec {
                    gap: 4.0,
                    background: Some(Rgba::new(0.5, 0.5, 0.5, 1.0)),
                    radius: 8.0,
                    border_width: 1.0,
                    border_color: Some(Rgba::new(0.4, 0.4, 0.4, 1.0)),
                    on_scroll: Some(24),
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 14,
                parent: Some(10),
                index: 3,
                node: NodeKind::Overlay(OverlaySpec {
                    open: true,
                    anchor: Some(11),
                    placement: LayerSide::Above,
                    on_dismiss: Some(23),
                    radius: 8.0,
                    border_width: 1.0,
                    border_color: Some(Rgba::new(0.4, 0.4, 0.4, 1.0)),
                    ..Default::default()
                }),
            },
            TreeOp::Insert {
                id: 15,
                parent: Some(10),
                index: 4,
                node: NodeKind::Image(ImageSpec {
                    src: "a.png".into(),
                    width: Dim::Px(64.0),
                    height: Dim::Auto,
                    fit: ImageFit::Cover,
                }),
            },
        ],
    });
    let all_hex: String = encode_command(&all).iter().map(|b| format!("{b:02x}")).collect();
    let batch = Outgoing::EventBatch(EventBatch {
        window: 0,
        events: vec![
            Event::Callback {
                id: 12,
                text: Some("abc".into()),
            },
            Event::Callback { id: 4, text: None },
            Event::Closed,
        ],
    });
    let batch_hex: String = encode_outgoing(&batch)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let layout_msg = Outgoing::LayoutResult(LayoutResult {
        node: 7,
        x: 1.5,
        y: 2.0,
        w: 30.25,
        h: 8.0,
    });
    let layout_hex: String = encode_outgoing(&layout_msg)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    println!("PATCH_HEX={patch_hex}");
    println!("ALL_HEX={all_hex}");
    assert_eq!(patch_hex, PATCH_HEX);
    assert_eq!(all_hex, ALL_NODES_HEX);
    assert_eq!(batch_hex, BATCH_HEX);
    assert_eq!(layout_hex, LAYOUT_HEX);
    let theme_batch = Outgoing::EventBatch(EventBatch {
        window: 0,
        events: vec![Event::ThemeChanged { dark: true }],
    });
    let theme_hex: String = encode_outgoing(&theme_batch)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    assert_eq!(theme_hex, THEME_BATCH_HEX);
    assert_eq!(
        decode_outgoing(&encode_outgoing(&theme_batch)).unwrap(),
        theme_batch
    );
    let scroll_batch = Outgoing::EventBatch(EventBatch {
        window: 0,
        events: vec![Event::Scroll {
            id: 12,
            x: 0.0,
            y: 48.0,
        }],
    });
    let scroll_hex: String = encode_outgoing(&scroll_batch)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    println!("SCROLL_BATCH_HEX={scroll_hex}");
    assert_eq!(scroll_hex, SCROLL_BATCH_HEX);
    assert_eq!(
        decode_outgoing(&encode_outgoing(&scroll_batch)).unwrap(),
        scroll_batch
    );
    // Round-trip consistency
    assert_eq!(decode_command(&encode_command(&patch)).unwrap(), patch);
    assert_eq!(decode_command(&encode_command(&all)).unwrap(), all);
    assert_eq!(decode_outgoing(&encode_outgoing(&batch)).unwrap(), batch);
    assert_eq!(
        decode_outgoing(&encode_outgoing(&layout_msg)).unwrap(),
        layout_msg
    );
}
