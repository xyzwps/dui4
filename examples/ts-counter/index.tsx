import { existsSync } from "node:fs";
import { For, Show, createSignal } from "solid-js";
import { mount, theme } from "@nui/solid";

// Resolve from the example directory (`just e ts-counter`) or the repo root (packed exe).
const imageSrc =
  ["assets/nui-demo.png", "examples/ts-counter/assets/nui-demo.png"].find((p) => existsSync(p)) ??
  "assets/nui-demo.png";

function App() {
  const [count, setCount] = createSignal(0);
  const [name, setName] = createSignal("nui");
  const [note, setNote] = createSignal("这段输入内容很长，会在窄输入框里保持单行并横向滚动");
  const [bio, setBio] = createSignal("第一行内容\n这是一段比较长的多行文本，开启 wrap 后会在输入框内自动折行并支持上下滚动。");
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

      <view direction="row" gap={16} align="start">
        <view
          direction="column"
          gap={8}
          width={260}
          padding={12}
          background={theme().colors.surface}
        >
          <text color={theme().colors.textMuted}>text 默认 wrap=true</text>
          <view width={180} padding={8} background={theme().colors.surfaceAlt}>
            <text color={theme().colors.text}>
              这是一段比较长的文本，默认会在窄容器里自动换行。
            </text>
          </view>
          <text color={theme().colors.textMuted}>text wrap=false</text>
          <view width={180} padding={8} background={theme().colors.surfaceAlt}>
            <text wrap={false} color={theme().colors.text}>
              这是一段比较长的文本，不会换行。
            </text>
          </view>
        </view>

        <view
          direction="column"
          gap={8}
          width={320}
          padding={12}
          background={theme().colors.surface}
        >
          <text color={theme().colors.textMuted}>button 默认不换行（内容被裁剪）</text>
          <button width={180}>一个很长很长很长的按钮文字</button>
          <text color={theme().colors.textMuted}>button 内显式 wrap=true</text>
          <button width={180}>
            <text wrap={true}>一个很长很长很长的按钮文字</text>
          </button>
          <text color={theme().colors.textMuted}>input 默认单行，内容横向滚动</text>
          <input
            width={180}
            value={note()}
            placeholder="输入内容…"
            onChange={(text) => setNote(text)}
          />
          <text color={theme().colors.textMuted}>
            input wrap=true（类似 textarea，Enter 换行，Ctrl+Enter 提交）
          </text>
          <input
            width={280}
            height={110}
            wrap={true}
            value={bio()}
            placeholder="写点什么…"
            onChange={(text) => setBio(text)}
            onSubmit={(text) => setNote("提交了：" + text)}
          />
          <text color={theme().colors.textMuted}>字数：{bio().length}</text>
        </view>
      </view>

      <view
        direction="row"
        gap={14}
        align="center"
        padding={12}
        background={theme().colors.surface}
      >
        <view direction="column" gap={6} align="center">
          <text sizePx={12} color={theme().colors.textMuted}>
            contain
          </text>
          <view
            width={120}
            height={100}
            align="center"
            justify="center"
            background={theme().colors.surfaceAlt}
          >
            <image src={imageSrc} width={120} height={100} fit="contain" />
          </view>
        </view>
        <view direction="column" gap={6} align="center">
          <text sizePx={12} color={theme().colors.textMuted}>
            cover
          </text>
          <view width={120} height={100} background={theme().colors.surfaceAlt}>
            <image src={imageSrc} width={120} height={100} fit="cover" />
          </view>
        </view>
        <view direction="column" gap={6} align="center">
          <text sizePx={12} color={theme().colors.textMuted}>
            fill
          </text>
          <view width={120} height={100} background={theme().colors.surfaceAlt}>
            <image src={imageSrc} width={120} height={100} fit="fill" />
          </view>
        </view>
        <view direction="column" gap={6} align="center">
          <text sizePx={12} color={theme().colors.textMuted}>
            height=70 自动宽度
          </text>
          <view height={100} justify="center">
            <image src={imageSrc} height={70} />
          </view>
        </view>
      </view>
    </view>
  );
}

mount(App, { title: "nui · Solid 计数器", width: 900, height: 920 });
