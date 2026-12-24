import { createSignal } from "solid-js";
import { createTheme, mount, setTheme, theme } from "@dui4/solid";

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
  const [clicks, setClicks] = createSignal(0);
  const [name, setName] = createSignal("dui4");

  return (
    <view
      direction="column"
      gap={14}
      padding={24}
      width="100%"
      height="100%"
      background={theme().colors.background}
    >
      <text sizePx={26} color={theme().colors.text}>
        dui4 P5 · 主题体系
      </text>
      <text sizePx={theme().font.base} color={theme().colors.textMuted}>
        当前主色按钮点击 {clicks()} 次 · 名字：{name()} · 字号 {theme().font.button}/
        {theme().font.base}
      </text>
      <view direction="row" gap={10}>
        <button onPress={() => setClicks((n) => n + 1)}>默认主按钮 +1</button>
        <button onPress={() => setTheme("dark")}>深色</button>
        <button onPress={() => setTheme("light")}>浅色</button>
        <button onPress={() => setTheme(custom)}>自定义</button>
      </view>
      <view direction="row" gap={10} padding={12} background={theme().colors.surface}>
        <input
          value={name()}
          placeholder="输入名字…"
          grow={1}
          onChange={(v) => setName(v)}
        />
        <text sizePx={theme().font.small} color={theme().colors.textMuted}>
          默认按钮
        </text>
        <button onPress={() => setName("")}>清空</button>
      </view>
      <text sizePx={theme().font.small} color={theme().colors.textMuted}>
        按 F12 打开 devtools 检查器 · AccessKit 已接入系统无障碍树
      </text>
    </view>
  );
}

mount(App, { title: "dui4 P5 · TS 主题", width: 960, height: 460, theme: "light" });
