// Protocol codec: version varint + postcard payload (varint uses LEB128, f32 is little-endian).
// Mirrors the golden vectors in crates/dui4-bridge/src/protocol.rs; any format change must be made on both sides.

import {
  type ColorStates,
  type Command,
  type Dim,
  type Event,
  type Insets,
  type NodeKind,
  type Outgoing,
  PROTOCOL_VERSION,
  type Rgba,
  type TreeOp,
} from "./protocol";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

class Writer {
  private buf = new Uint8Array(128);
  private len = 0;
  private view = new DataView(this.buf.buffer);

  private ensure(n: number): void {
    const need = this.len + n;
    if (need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < need) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }

  u8(v: number): void {
    this.ensure(1);
    this.buf[this.len++] = v & 0xff;
  }

  bool(v: boolean): void {
    this.u8(v ? 1 : 0);
  }

  varint(v: number): void {
    if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) {
      throw new RangeError(`varint 超出 u32 范围：${v}`);
    }
    let n = v >>> 0;
    while (n >= 0x80) {
      this.u8((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    this.u8(n);
  }

  f32(v: number): void {
    this.ensure(4);
    this.view.setFloat32(this.len, v, true);
    this.len += 4;
  }

  bytes(b: Uint8Array): void {
    this.ensure(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }

  str(s: string): void {
    const b = textEncoder.encode(s);
    this.varint(b.length);
    this.bytes(b);
  }

  opt<T>(v: T | null | undefined, write: (v: T) => void): void {
    if (v === null || v === undefined) {
      this.u8(0);
    } else {
      this.u8(1);
      write(v);
    }
  }

  finish(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

class Reader {
  private pos = 0;
  private view: DataView;

  constructor(private buf: Uint8Array) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  private need(n: number): void {
    if (this.pos + n > this.buf.length) throw new Error("消息被截断");
  }

  u8(): number {
    this.need(1);
    return this.buf[this.pos++]!;
  }

  bool(): boolean {
    const b = this.u8();
    if (b > 1) throw new Error(`非法 bool 字节：${b}`);
    return b === 1;
  }

  varint(): number {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = this.u8();
      result += (b & 0x7f) * 2 ** shift;
      if ((b & 0x80) === 0) return result;
      shift += 7;
      if (shift > 35) throw new Error("varint 过长");
    }
  }

  f32(): number {
    this.need(4);
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }

  str(): string {
    const len = this.varint();
    this.need(len);
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return textDecoder.decode(slice);
  }

  remaining(): number {
    return this.buf.length - this.pos;
  }
}

function encodeInsets(w: Writer, i: Insets): void {
  w.f32(i.top);
  w.f32(i.right);
  w.f32(i.bottom);
  w.f32(i.left);
}

function encodeRgba(w: Writer, c: Rgba): void {
  w.f32(c.r);
  w.f32(c.g);
  w.f32(c.b);
  w.f32(c.a);
}

function encodeDim(w: Writer, d: Dim): void {
  w.varint(d.t);
  if (d.t !== 0) w.f32(d.v);
}

function encodeColorStates(w: Writer, s: ColorStates): void {
  encodeRgba(w, s.normal);
  w.opt(s.hover, (c) => encodeRgba(w, c));
  w.opt(s.active, (c) => encodeRgba(w, c));
  w.opt(s.focus, (c) => encodeRgba(w, c));
}

function encodeNodeKind(w: Writer, node: NodeKind): void {
  switch (node.type) {
    case "view": {
      const s = node.spec;
      w.varint(0);
      w.varint(s.direction);
      w.varint(s.justify);
      w.varint(s.align);
      w.f32(s.gap);
      encodeInsets(w, s.padding);
      encodeInsets(w, s.margin);
      w.opt(s.background, (c) => encodeRgba(w, c));
      w.f32(s.grow);
      encodeDim(w, s.width);
      encodeDim(w, s.height);
      w.f32(s.radius);
      w.f32(s.border_width);
      w.opt(s.border_color, (c) => encodeRgba(w, c));
      w.opt(s.window_role, (r) => w.varint(r));
      break;
    }
    case "text": {
      const s = node.spec;
      w.varint(1);
      w.str(s.content);
      w.f32(s.font_size);
      encodeRgba(w, s.color);
      w.bool(s.wrap);
      w.varint(s.font_weight);
      w.f32(s.line_height);
      w.opt(s.font_family, (v) => w.str(v));
      w.varint(s.font_style);
      w.f32(s.letter_spacing);
      w.varint(s.text_decoration);
      break;
    }
    case "button": {
      const s = node.spec;
      w.varint(2);
      encodeColorStates(w, s.background);
      encodeRgba(w, s.color);
      w.f32(s.font_size);
      encodeInsets(w, s.padding);
      encodeInsets(w, s.margin);
      encodeDim(w, s.width);
      w.varint(s.justify);
      w.opt(s.on_press, (id) => w.varint(id));
      w.opt(s.on_hover, (id) => w.varint(id));
      w.opt(s.on_focus, (id) => w.varint(id));
      w.f32(s.border_width);
      w.opt(s.border_color, (c) => encodeColorStates(w, c));
      w.f32(s.ring_width);
      w.f32(s.ring_offset);
      w.opt(s.ring_color, (c) => encodeColorStates(w, c));
      w.f32(s.radius);
      encodeDim(w, s.height);
      w.f32(s.grow);
      w.opt(s.window_role, (r) => w.varint(r));
      break;
    }
    case "input": {
      const s = node.spec;
      w.varint(3);
      w.str(s.value);
      w.str(s.placeholder);
      w.f32(s.font_size);
      encodeRgba(w, s.color);
      encodeRgba(w, s.placeholder_color);
      encodeColorStates(w, s.background);
      encodeRgba(w, s.caret_color);
      encodeRgba(w, s.selection_color);
      encodeInsets(w, s.padding);
      encodeInsets(w, s.margin);
      encodeDim(w, s.width);
      encodeDim(w, s.height);
      w.f32(s.grow);
      w.bool(s.wrap);
      w.opt(s.on_change, (id) => w.varint(id));
      w.opt(s.on_submit, (id) => w.varint(id));
      w.opt(s.on_hover, (id) => w.varint(id));
      w.opt(s.on_focus, (id) => w.varint(id));
      w.f32(s.radius);
      w.f32(s.border_width);
      w.opt(s.border_color, (c) => encodeColorStates(w, c));
      w.f32(s.ring_width);
      w.f32(s.ring_offset);
      w.opt(s.ring_color, (c) => encodeColorStates(w, c));
      w.varint(s.font_weight);
      w.opt(s.font_family, (v) => w.str(v));
      w.varint(s.font_style);
      w.f32(s.letter_spacing);
      w.varint(s.text_decoration);
      break;
    }
    case "scroll": {
      const s = node.spec;
      w.varint(4);
      encodeDim(w, s.width);
      encodeDim(w, s.height);
      w.f32(s.grow);
      encodeInsets(w, s.padding);
      w.f32(s.gap);
      w.opt(s.background, (c) => encodeRgba(w, c));
      w.f32(s.radius);
      w.f32(s.border_width);
      w.opt(s.border_color, (c) => encodeRgba(w, c));
      w.opt(s.on_scroll, (id) => w.varint(id));
      break;
    }
    case "overlay": {
      const s = node.spec;
      w.varint(5);
      w.bool(s.open);
      w.opt(s.anchor, (id) => w.varint(id));
      w.varint(s.placement);
      w.f32(s.offset);
      w.opt(s.on_dismiss, (id) => w.varint(id));
      w.opt(s.background, (c) => encodeRgba(w, c));
      encodeInsets(w, s.padding);
      w.f32(s.gap);
      encodeDim(w, s.width);
      w.f32(s.radius);
      w.f32(s.border_width);
      w.opt(s.border_color, (c) => encodeRgba(w, c));
      break;
    }
    case "image": {
      const s = node.spec;
      w.varint(6);
      w.str(s.src);
      encodeDim(w, s.width);
      encodeDim(w, s.height);
      w.varint(s.fit);
      break;
    }
  }
}

function encodeTreeOp(w: Writer, op: TreeOp): void {
  switch (op.type) {
    case "insert":
      w.varint(0);
      w.varint(op.id);
      w.opt(op.parent, (id) => w.varint(id));
      w.varint(op.index);
      encodeNodeKind(w, op.node);
      break;
    case "update":
      w.varint(1);
      w.varint(op.id);
      encodeNodeKind(w, op.node);
      break;
    case "remove":
      w.varint(2);
      w.varint(op.id);
      break;
    case "move":
      w.varint(3);
      w.varint(op.id);
      w.opt(op.parent, (id) => w.varint(id));
      w.varint(op.index);
      break;
  }
}

export function encodeCommand(cmd: Command): Uint8Array {
  const w = new Writer();
  w.varint(PROTOCOL_VERSION);
  switch (cmd.type) {
    case "createWindow":
      w.varint(0);
      w.str(cmd.title);
      w.f32(cmd.width);
      w.f32(cmd.height);
      w.bool(cmd.decorations);
      break;
    case "patch":
      w.varint(1);
      w.varint(cmd.window);
      w.varint(cmd.ops.length);
      for (const op of cmd.ops) encodeTreeOp(w, op);
      break;
    case "focus":
      w.varint(2);
      w.varint(cmd.node);
      break;
    case "blur":
      w.varint(3);
      w.varint(cmd.node);
      break;
    case "eventReply":
      w.varint(4);
      w.varint(cmd.callback);
      w.bool(cmd.handled);
      break;
    case "queryLayout":
      w.varint(5);
      w.varint(cmd.node);
      break;
    case "windowAction":
      w.varint(6);
      w.varint(cmd.action);
      break;
  }
  return w.finish();
}

function decodeEvent(r: Reader): Event {
  const variant = r.varint();
  if (variant === 0) {
    const id = r.varint();
    const hasText = r.u8();
    if (hasText > 1) throw new Error(`非法 Option 标签：${hasText}`);
    const text = hasText === 1 ? r.str() : null;
    return { type: "callback", id, text };
  }
  if (variant === 1) return { type: "closed" };
  if (variant === 2) return { type: "themeChanged", dark: r.bool() };
  if (variant === 3) {
    const id = r.varint();
    const x = r.f32();
    const y = r.f32();
    return { type: "scroll", id, x, y };
  }
  if (variant === 4) return { type: "windowState", maximized: r.bool() };
  throw new Error(`未知 Event 变体：${variant}`);
}

export function decodeOutgoing(bytes: Uint8Array): Outgoing {
  const r = new Reader(bytes);
  const version = r.varint();
  if (version !== PROTOCOL_VERSION) {
    throw new Error(`协议版本不匹配：TS 面 ${PROTOCOL_VERSION}，原生库 ${version}`);
  }
  const variant = r.varint();
  let msg: Outgoing;
  if (variant === 0) {
    const window = r.varint();
    const count = r.varint();
    const events: Event[] = [];
    for (let i = 0; i < count; i++) events.push(decodeEvent(r));
    msg = { type: "eventBatch", batch: { window, events } };
  } else if (variant === 1) {
    const node = r.varint();
    const x = r.f32();
    const y = r.f32();
    const w = r.f32();
    const h = r.f32();
    msg = { type: "layoutResult", layout: { node, x, y, w, h } };
  } else {
    throw new Error(`未知 Outgoing 变体：${variant}`);
  }
  if (r.remaining() !== 0) throw new Error(`消息尾部还有 ${r.remaining()} 字节未消费`);
  return msg;
}
