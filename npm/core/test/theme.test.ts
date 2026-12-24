import { afterEach, expect, test } from "bun:test";
import type { ButtonSpec, InputSpec, OverlaySpec, TextSpec } from "../src/protocol";
import { toRgba } from "../src/spec";
import {
  createTheme,
  darkTheme,
  getSystemTheme,
  getTheme,
  lightTheme,
  onSystemThemeChange,
  onThemeChange,
  setSystemTheme,
  setTheme,
} from "../src/theme";
import { Button, Input, Overlay, Text } from "../src/vdom";

afterEach(() => {
  setTheme(darkTheme);
  setSystemTheme("dark");
});

test("dark 主题默认值与原硬编码一致", () => {
  const text = Text("hi");
  const ts = text.props as TextSpec;
  expect(ts.font_size).toBe(15);
  expect(ts.color).toEqual({ r: 235 / 255, g: 236 / 255, b: 244 / 255, a: 1 });
  expect(ts.wrap).toBe(true);
  expect(ts.font_weight).toBe(400);
  expect(ts.line_height).toBe(0);
  expect(ts.font_family).toBeNull();
  expect(ts.font_style).toBe(0);
  expect(ts.letter_spacing).toBe(0);
  expect(ts.text_decoration).toBe(0);

  const btn = Button({}, "ok");
  const bs = btn.props as { background: unknown; color: unknown; font_size: number; padding: unknown };
  expect(bs.background).toEqual({ normal: { r: 0.25, g: 0.45, b: 0.9, a: 1 }, hover: null, active: null, focus: null });
  expect(bs.font_size).toBe(16);
  expect(bs.padding).toEqual({ top: 8, right: 16, bottom: 8, left: 16 });
  expect((btn.children[0]!.props as TextSpec).color).toEqual({ r: 245 / 255, g: 245 / 255, b: 250 / 255, a: 1 });
  expect((btn.children[0]!.props as TextSpec).wrap).toBe(false);

  const input = Input({ value: "" });
  const ins = input.props as InputSpec;
  expect(ins.padding).toEqual({ top: 8, right: 10, bottom: 8, left: 10 });
  expect(ins.background).toEqual({
    normal: { r: 0.11, g: 0.115, b: 0.14, a: 1 },
    hover: null,
    active: null,
    focus: null,
  });
  expect(ins.placeholder_color).toEqual({ r: 120 / 255, g: 126 / 255, b: 142 / 255, a: 1 });

  const overlay = Overlay({ open: true });
  const os = overlay.props as OverlaySpec;
  expect(os.background).toEqual({ r: 0.17, g: 0.18, b: 0.22, a: 0.98 });
  expect(os.padding).toEqual({ top: 8, right: 8, bottom: 8, left: 8 });
  expect(os.gap).toBe(4);
});

test("切换 light 主题后未显式指定的属性跟着变", () => {
  setTheme("light");
  expect(getTheme()).toBe(lightTheme);
  const ts = Text("hi").props as TextSpec;
  expect(ts.color).toEqual({ r: 0.09, g: 0.1, b: 0.13, a: 1 });
  const bs = Button({}, "ok").props as { background: unknown };
  expect(bs.background).toEqual({ normal: { r: 0.2, g: 0.42, b: 0.88, a: 1 }, hover: null, active: null, focus: null });
  const ins = Input({ value: "" }).props as InputSpec;
  expect(ins.background).toEqual({ normal: { r: 1, g: 1, b: 1, a: 1 }, hover: null, active: null, focus: null });
  const os = Overlay({ open: true }).props as OverlaySpec;
  expect(os.background).toEqual({ r: 1, g: 1, b: 1, a: 0.98 });
});

test("显式传入的属性不被主题覆盖", () => {
  setTheme("light");
  const bs = Button({ background: [0.1, 0.2, 0.3, 1], color: [1, 0, 0, 1], padding: 6 }, "ok").props as ButtonSpec & {
    padding: unknown;
  };
  expect(bs.background).toEqual({ normal: { r: 0.1, g: 0.2, b: 0.3, a: 1 }, hover: null, active: null, focus: null });
  expect(bs.color).toEqual({ r: 1, g: 0, b: 0, a: 1 });
  expect(bs.padding).toEqual({ top: 6, right: 6, bottom: 6, left: 6 });
});

test("颜色支持 #rrggbb 和 #rgb", () => {
  expect(toRgba("#ff8000")).toEqual({ r: 1, g: 128 / 255, b: 0, a: 1 });
  expect(toRgba("#F80")).toEqual({ r: 1, g: 136 / 255, b: 0, a: 1 });
  expect((Text("hi", { color: "#000" }).props as TextSpec).color).toEqual({ r: 0, g: 0, b: 0, a: 1 });

  const custom = createTheme({ colors: { primary: "#f00" } });
  setTheme(custom);
  expect((Button({}, "x").props as { background: unknown }).background).toEqual({
    normal: { r: 1, g: 0, b: 0, a: 1 },
    hover: null,
    active: null,
    focus: null,
  });

  expect(() => toRgba("#ff00")).toThrow("不支持的颜色写法");
  expect(() => toRgba("#ggg")).toThrow("不支持的颜色写法");
});

test("颜色支持 Web 标准色名", () => {
  expect(toRgba("red")).toEqual({ r: 1, g: 0, b: 0, a: 1 });
  expect(toRgba(" RebeccaPurple ")).toEqual({ r: 0x66 / 255, g: 0x33 / 255, b: 0x99 / 255, a: 1 });
  expect((Text("hi", { color: "steelblue" }).props as TextSpec).color).toEqual({
    r: 0x46 / 255,
    g: 0x82 / 255,
    b: 0xb4 / 255,
    a: 1,
  });
  expect(() => toRgba("notacolor" as "red")).toThrow("不支持的颜色写法");
});

test("Text 的 wrap 默认开启，显式传入时覆盖默认值", () => {
  expect((Text("hi", { wrap: false }).props as TextSpec).wrap).toBe(false);
  expect((Text("hi", { wrap: true }).props as TextSpec).wrap).toBe(true);
});

test("Text 与 Input 字体属性归一化为协议字段", () => {
  const ts = Text("hi", {
    fontSize: 18,
    fontWeight: 600,
    fontFamily: "  serif  ",
    fontStyle: "italic",
    letterSpacing: 1.25,
    textDecoration: "line-through",
  }).props as TextSpec;
  expect(ts.font_size).toBe(18);
  expect(ts.font_weight).toBe(600);
  expect(ts.font_family).toBe("serif");
  expect(ts.font_style).toBe(1);
  expect(ts.letter_spacing).toBe(1.25);
  expect(ts.text_decoration).toBe(2);

  const blankFamily = Text("hi", { fontFamily: "   " }).props as TextSpec;
  expect(blankFamily.font_family).toBeNull();

  const ins = Input({
    value: "",
    fontSize: 17,
    fontWeight: 700,
    fontFamily: "monospace",
    fontStyle: "oblique",
    letterSpacing: 0.5,
    textDecoration: "overline",
  }).props as InputSpec;
  expect(ins.font_size).toBe(17);
  expect(ins.font_weight).toBe(700);
  expect(ins.font_family).toBe("monospace");
  expect(ins.font_style).toBe(2);
  expect(ins.letter_spacing).toBe(0.5);
  expect(ins.text_decoration).toBe(3);
});

test("createTheme 深合并覆盖，setTheme 通知订阅者", () => {
  const custom = createTheme({
    colors: { primary: [1, 0, 0, 1] },
    font: { button: 20 },
  });
  expect(custom.colors.text).toEqual(darkTheme.colors.text);
  expect(custom.space).toEqual(darkTheme.space);
  expect((Button({}, "x").props as { font_size: number }).font_size).toBe(16);

  let hits = 0;
  const stop = onThemeChange(() => {
    hits++;
  });
  setTheme(custom);
  expect(hits).toBe(1);
  expect((Button({}, "x").props as { background: unknown }).background).toEqual({
    normal: { r: 1, g: 0, b: 0, a: 1 },
    hover: null,
    active: null,
    focus: null,
  });
  expect((Button({}, "x").props as { font_size: number }).font_size).toBe(20);

  setTheme(custom);
  expect(hits).toBe(1);
  stop();
  setTheme(darkTheme);
  expect(hits).toBe(1);
});

test("setTheme system 跟随系统外观变化", () => {
  setSystemTheme("dark");
  setTheme("system");
  expect(getTheme()).toBe(darkTheme);

  let themeHits = 0;
  let systemHits = 0;
  const stopTheme = onThemeChange(() => {
    themeHits++;
  });
  const stopSystem = onSystemThemeChange(() => {
    systemHits++;
  });

  setSystemTheme("light");
  expect(getTheme()).toBe(lightTheme);
  expect(getSystemTheme()).toBe("light");
  expect(themeHits).toBe(1);
  expect(systemHits).toBe(1);

  setSystemTheme("light");
  expect(systemHits).toBe(1);
  stopTheme();
  stopSystem();
});

test("显式主题不受系统变化影响，切回 system 后按当前系统解析", () => {
  setSystemTheme("dark");
  setTheme("light");
  setSystemTheme("light");
  expect(getTheme()).toBe(lightTheme);
  setTheme("dark");
  expect(getTheme()).toBe(darkTheme);
  setTheme("system");
  expect(getTheme()).toBe(lightTheme);
});
