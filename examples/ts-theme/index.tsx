import { createSignal } from "solid-js";
import { Button, Input, Text, View, createTheme, mount, setTheme, theme } from "@nui/solid";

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
  const [name, setName] = createSignal("nui");

  return (
    <View
      direction="column"
      gap={14}
      padding={24}
      width="100%"
      height="100%"
      background={theme().colors.background}
    >
      <Text sizePx={26} color={theme().colors.text}>
        nui P5 · 主题体系
      </Text>
      <Text sizePx={theme().font.base} color={theme().colors.textMuted}>
        当前主色按钮点击 {clicks()} 次 · 名字：{name()} · 字号 {theme().font.button}/
        {theme().font.base}
      </Text>
      <View direction="row" gap={10}>
        <Button onPress={() => setClicks((n) => n + 1)}>默认主按钮 +1</Button>
        <Button onPress={() => setTheme("dark")}>深色</Button>
        <Button onPress={() => setTheme("light")}>浅色</Button>
        <Button onPress={() => setTheme(custom)}>自定义</Button>
      </View>
      <View direction="row" gap={10} padding={12} background={theme().colors.surface}>
        <Input
          value={name()}
          placeholder="输入名字…"
          grow={1}
          onChange={(v) => setName(v)}
        />
        <Text sizePx={theme().font.small} color={theme().colors.textMuted}>
          默认按钮
        </Text>
        <Button onPress={() => setName("")}>清空</Button>
      </View>
      <Text sizePx={theme().font.small} color={theme().colors.textMuted}>
        按 F12 打开 devtools 检查器 · AccessKit 已接入系统无障碍树
      </Text>
    </View>
  );
}

mount(App, { title: "nui P5 · TS 主题", width: 960, height: 460, theme: "light" });
