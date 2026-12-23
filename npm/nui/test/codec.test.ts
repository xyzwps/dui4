import { expect, test } from "bun:test";
import { decodeOutgoing, encodeCommand } from "../src/codec";
import type { Command, Dim, Insets, Rgba } from "../src/protocol";

// Byte-for-byte identical to the golden vectors in crates/nui-bridge/tests/bridge.rs (locks the wire format across languages)
const PATCH_HEX =
  "040100050001000000000003000000000000000000000000000000000000000000000000000000000000000000000000010000803e0000003f0000403f0000803f00000000010000c8420000020101000102686900007041eceb6b3fedec6c3ff5f4743f0000803f0101020106e4bda0e5a5bd00007041eceb6b3fedec6c3ff5f4743f0000803f0003020101000202";
const ALL_NODES_HEX =
  "04010006000a00000000000300000000000000000000000000000000000000000000000000000000000000000000000000000000000000000b010a00020000803e6666e63e6666663f0000803ff6f5753ff6f5753ffbfa7a3f0000803f000080410000004100008041000000410000804100000000000000000000000000000000020000003f010114000c010a01030176017000007041eceb6b3fedec6c3ff5f4743f0000803ff1f0f03efdfcfc3e8f8e0e3f0000803fae47e13d1f85eb3d295c0f3e0000803fec51383fe17a543f0000803f0000803f9a99993e8fc2f53e6666663f6666e63e0000004100002041000000410000204100000000000000000000000000000000000100001842000000000001150116000d010a0204000100004843000000000000000000000000000000000000000000008040010000003f0000003f0000003f0000803f000e010a030501010b010000c0400117017b142e3eec51383eae47613e48e17a3f000000410000004100000041000000410000804000000f010a040605612e706e6701000080420001";
const BATCH_HEX = "04000003000c010361626300040001";
const LAYOUT_HEX = "0401070000c03f000000400000f24100000041";

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const TEXT_COLOR: Rgba = { r: 235 / 255, g: 236 / 255, b: 244 / 255, a: 1 };
const AUTO: Dim = { t: 0 };
const PX = (v: number): Dim => ({ t: 1, v });
const PERCENT = (v: number): Dim => ({ t: 2, v });

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

test("patch 编码与 Rust golden 一致", () => {
  const cmd: Command = {
    type: "patch",
    window: 0,
    ops: [
      {
        type: "insert",
        id: 1,
        parent: null,
        index: 0,
        node: {
          type: "view",
          spec: {
            direction: 0,
            justify: 0,
            align: 3,
            gap: 0,
            padding: ZERO,
            margin: ZERO,
            background: { r: 0.25, g: 0.5, b: 0.75, a: 1 },
            grow: 0,
            width: PX(100),
            height: AUTO,
          },
        },
      },
      {
        type: "insert",
        id: 2,
        parent: 1,
        index: 0,
        node: { type: "text", spec: { content: "hi", size_px: 15, color: TEXT_COLOR, wrap: true } },
      },
      {
        type: "update",
        id: 2,
        node: { type: "text", spec: { content: "你好", size_px: 15, color: TEXT_COLOR, wrap: false } },
      },
      { type: "move", id: 2, parent: 1, index: 0 },
      { type: "remove", id: 2 },
    ],
  };
  expect(toHex(encodeCommand(cmd))).toBe(PATCH_HEX);
});

test("七种节点 spec 编码与 Rust golden 一致", () => {
  const cmd: Command = {
    type: "patch",
    window: 0,
    ops: [
      {
        type: "insert",
        id: 10,
        parent: null,
        index: 0,
        node: {
          type: "view",
          spec: {
            direction: 0,
            justify: 0,
            align: 3,
            gap: 0,
            padding: ZERO,
            margin: ZERO,
            background: null,
            grow: 0,
            width: AUTO,
            height: AUTO,
          },
        },
      },
      {
        type: "insert",
        id: 11,
        parent: 10,
        index: 0,
        node: {
          type: "button",
          spec: {
            background: { r: 0.25, g: 0.45, b: 0.9, a: 1 },
            color: { r: 245 / 255, g: 245 / 255, b: 250 / 255, a: 1 },
            size_px: 16,
            padding: { top: 8, right: 16, bottom: 8, left: 16 },
            margin: ZERO,
            width: PERCENT(0.5),
            justify: 1,
            on_press: 20,
          },
        },
      },
      {
        type: "insert",
        id: 12,
        parent: 10,
        index: 1,
        node: {
          type: "input",
          spec: {
            value: "v",
            placeholder: "p",
            size_px: 15,
            color: TEXT_COLOR,
            placeholder_color: { r: 120 / 255, g: 126 / 255, b: 142 / 255, a: 1 },
            background: { r: 0.11, g: 0.115, b: 0.14, a: 1 },
            caret_color: { r: 0.72, g: 0.83, b: 1, a: 1 },
            selection_color: { r: 0.3, g: 0.48, b: 0.9, a: 0.45 },
            padding: { top: 8, right: 10, bottom: 8, left: 10 },
            margin: ZERO,
            width: AUTO,
            height: PX(38),
            grow: 0,
            wrap: false,
            on_change: 21,
            on_submit: 22,
          },
        },
      },
      {
        type: "insert",
        id: 13,
        parent: 10,
        index: 2,
        node: {
          type: "scroll",
          spec: {
            width: AUTO,
            height: PX(200),
            grow: 0,
            padding: ZERO,
            gap: 4,
            background: { r: 0.5, g: 0.5, b: 0.5, a: 1 },
          },
        },
      },
      {
        type: "insert",
        id: 14,
        parent: 10,
        index: 3,
        node: {
          type: "overlay",
          spec: {
            open: true,
            anchor: 11,
            placement: 1,
            offset: 6,
            on_dismiss: 23,
            background: { r: 0.17, g: 0.18, b: 0.22, a: 0.98 },
            padding: { top: 8, right: 8, bottom: 8, left: 8 },
            gap: 4,
            width: AUTO,
          },
        },
      },
      {
        type: "insert",
        id: 15,
        parent: 10,
        index: 4,
        node: {
          type: "image",
          spec: {
            src: "a.png",
            width: PX(64),
            height: AUTO,
            fit: 1,
          },
        },
      },
    ],
  };
  expect(toHex(encodeCommand(cmd))).toBe(ALL_NODES_HEX);
});

test("其余命令编码", () => {
  expect(toHex(encodeCommand({ type: "focus", node: 9 }))).toBe("040209");
  expect(toHex(encodeCommand({ type: "blur", node: 9 }))).toBe("040309");
  expect(toHex(encodeCommand({ type: "queryLayout", node: 9 }))).toBe("040509");
  expect(toHex(encodeCommand({ type: "eventReply", callback: 5, handled: true }))).toBe("04040501");
  expect(
    toHex(encodeCommand({ type: "createWindow", title: "hi", width: 400, height: 300 })),
  ).toBe("04000268690000c84300009643");
});

test("解码 Rust 发来的 EventBatch", () => {
  const bytes = Uint8Array.from(Buffer.from(BATCH_HEX, "hex"));
  expect(decodeOutgoing(bytes)).toEqual({
    type: "eventBatch",
    batch: {
      window: 0,
      events: [
        { type: "callback", id: 12, text: "abc" },
        { type: "callback", id: 4, text: null },
        { type: "closed" },
      ],
    },
  });
});

test("解码 Rust 发来的 LayoutResult", () => {
  const bytes = Uint8Array.from(Buffer.from(LAYOUT_HEX, "hex"));
  expect(decodeOutgoing(bytes)).toEqual({
    type: "layoutResult",
    layout: { node: 7, x: 1.5, y: 2, w: 30.25, h: 8 },
  });
});

test("协议版本不匹配直接报错", () => {
  const bad = Uint8Array.from(Buffer.from(BATCH_HEX, "hex"));
  bad[0] = 5;
  expect(() => decodeOutgoing(bad)).toThrow(/协议版本/);
});
