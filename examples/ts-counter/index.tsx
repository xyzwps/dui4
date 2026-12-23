import { For, Show, createSignal } from "solid-js";
import { mount, theme } from "@nui/solid";

function App() {
  const [count, setCount] = createSignal(0);
  const [name, setName] = createSignal("nui");
  const stars = () => Array.from({ length: Math.min(count(), 5) }, (_, i) => i);

  return (
    <view
      direction="column"
      justify="center"
      align="center"
      gap={18}
      width="100%"
      height="100%"
      background={theme().colors.background}
    >
      <text sizePx={theme().font.large} color={theme().colors.text}>
        Solid 点击 {count()} 次
      </text>
      <view direction="row" gap={8} align="center" height={30}>
        <For each={stars()}>{(i) => <text color={theme().colors.primary}>★{i + 1}</text>}</For>
        <Show when={count() >= 3}>
          <text color={theme().colors.textMuted}>已点三次以上</text>
        </Show>
      </view>
      <view direction="row" gap={10}>
        <button onPress={() => setCount((n) => n + 1)}>点我 +1</button>
        <button onPress={() => setCount(0)}>归零</button>
      </view>
      <view direction="row" gap={10} align="center" width="70%">
        <input
          value={name()}
          placeholder="输入名字…"
          grow={1}
          onChange={(text) => setName(text)}
        />
        <text color={theme().colors.textMuted}>你好，{name()}</text>
      </view>
    </view>
  );
}

mount(App, { title: "nui · Solid 计数器", width: 900, height: 540 });
