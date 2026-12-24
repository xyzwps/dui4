import { mount, theme } from "@dui4/solid";
import { createSignal } from "solid-js";

function Counter() {
  const [count, setCount] = createSignal(0);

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
      <text fontSize={22} color={theme().colors.text}>
        点击 {count()} 次
      </text>
      <button
        padding={{ top: 12, right: 22, bottom: 12, left: 22 }}
        fontSize={18}
        onPress={() => setCount((n) => n + 1)}
      >
        点我 +1
      </button>
      <button
        background={theme().colors.surface}
        color={theme().colors.text}
        padding={{ top: 8, right: 14, bottom: 8, left: 14 }}
        fontSize={14}
        onPress={() => setCount(0)}
      >
        归零
      </button>
    </view>
  );
}

mount(Counter, { title: "dui4 · 计数器（TSX）", width: 900, height: 520 });
