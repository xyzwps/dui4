import {
  Button,
  Input,
  Text,
  View,
  createTheme,
  getTheme,
  mount,
  setTheme,
  signal,
} from "@nui/core";

const custom = createTheme({
  colors: {
    background: [0.2, 0.12, 0.1, 1],
    surface: [0.3, 0.2, 0.16, 1],
    primary: [0.9, 0.32, 0.2, 1],
    primaryText: [1, 1, 1, 1],
  },
  font: { button: 18, base: 17 },
});

function App() {
  const clicks = signal(0);
  const name = signal("nui");
  const t = getTheme();
  return View(
    {
      direction: "column",
      gap: 14,
      padding: 24,
      width: "100%",
      height: "100%",
      background: t.colors.background,
    },
    [
      Text("nui P5 · 主题体系", { sizePx: 26, color: t.colors.text }),
      Text(`当前主色按钮点击 ${clicks()} 次 · 名字：${name()} · 字号 ${t.font.button}/${t.font.base}`, {
        sizePx: t.font.base,
        color: t.colors.textMuted,
      }),
      View({ direction: "row", gap: 10 }, [
        Button({ onPress: () => clicks((n) => n + 1) }, "默认主按钮 +1"),
        Button({ onPress: () => setTheme("dark") }, "深色"),
        Button({ onPress: () => setTheme("light") }, "浅色"),
        Button({ onPress: () => setTheme(custom) }, "自定义"),
      ]),
      View(
        {
          direction: "row",
          gap: 10,
          padding: 12,
          background: t.colors.surface,
        },
        [
          Input({
            value: name(),
            placeholder: "输入名字…",
            grow: 1,
            onChange: (v: string) => name(v),
          }),
          Text("默认按钮", { sizePx: t.font.small, color: t.colors.textMuted }),
          Button({ onPress: () => name("") }, "清空"),
        ],
      ),
      Text("按 F12 打开 devtools 检查器 · AccessKit 已接入系统无障碍树", {
        sizePx: t.font.small,
        color: t.colors.textMuted,
      }),
    ],
  );
}

mount(App, { title: "nui P5 · TS 主题", width: 960, height: 460, theme: "light" });
