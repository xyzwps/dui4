import { For, Show, createSignal } from "solid-js";
import { Button, Input, Text, View, mount, theme } from "@nui/solid";

function App() {
  const [count, setCount] = createSignal(0);
  const [name, setName] = createSignal("nui");
  const stars = () => Array.from({ length: Math.min(count(), 5) }, (_, i) => i);

  return (
    <View
      direction="column"
      justify="center"
      align="center"
      gap={18}
      width="100%"
      height="100%"
      background={theme().colors.background}
    >
      <Text sizePx={theme().font.large} color={theme().colors.text}>
        Solid 点击 {count()} 次
      </Text>
      <View direction="row" gap={8} align="center" height={30}>
        <For each={stars()}>{(i) => <Text color={theme().colors.primary}>★{i + 1}</Text>}</For>
        <Show when={count() >= 3}>
          <Text color={theme().colors.textMuted}>已点三次以上</Text>
        </Show>
      </View>
      <View direction="row" gap={10}>
        <Button onPress={() => setCount((n) => n + 1)}>点我 +1</Button>
        <Button onPress={() => setCount(0)}>归零</Button>
      </View>
      <View direction="row" gap={10} align="center" width="70%">
        <Input
          value={name()}
          placeholder="输入名字…"
          grow={1}
          onChange={(text) => setName(text)}
        />
        <Text color={theme().colors.textMuted}>你好，{name()}</Text>
      </View>
    </View>
  );
}

mount(App, { title: "nui · Solid 计数器", width: 900, height: 540 });
