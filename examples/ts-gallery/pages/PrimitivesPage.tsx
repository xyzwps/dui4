import type { SolidNode } from "@dui4/solid";
import { antdTheme, Flex } from "@dui4/ui";
import { createSignal, For } from "solid-js";
import demoImage from "../assets/dui4-demo.png";
import { Panel } from "../components/Panel";

const imageSrc = demoImage;

export function PrimitivesPage() {
  const t = () => antdTheme();
  const [clicks, setClicks] = createSignal(0);
  const [name, setName] = createSignal("");
  const [overlayOpen, setOverlayOpen] = createSignal(false);
  let overlayAnchor: SolidNode | undefined;

  return (
    <Panel>
      <Flex gap={12} align="center">
        <view direction="row" align="center" gap={12}>
          <text fontSize={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
            Built-in button pressed {clicks()} times
          </text>
          <button
            onPress={() => setClicks((n) => n + 1)}
            background={t().primary}
            color={t().white}
            fontSize={t().fontSize}
            padding={{ top: 0, right: 15, bottom: 0, left: 15 }}
            height={32}
            radius={t().borderRadius}
          >
            Press me
          </button>
        </view>
        <input
          value={name()}
          placeholder="Type your name…"
          width={220}
          height={32}
          fontSize={t().fontSize}
          color={t().text}
          placeholderColor={t().textPlaceholder}
          background={t().bgContainer}
          caretColor={t().primary}
          padding={{ top: 4, right: 11, bottom: 4, left: 11 }}
          radius={t().borderRadius}
          border={{ width: 1, color: t().border }}
          focusBorder={t().primary}
          onChange={(text) => setName(text)}
        />
        <text fontSize={t().fontSize} color={t().textSecondary} lineHeight={t().lineHeight}>
          {name() ? `Hello, ${name()}!` : "Your name appears here"}
        </text>
      </Flex>

      <Flex gap={12} align="center">
        <text fontSize={t().fontSize} color={t().text} fontWeight={600}>
          Semi-bold sans
        </text>
        <text fontSize={t().fontSize} color={t().text} fontStyle="italic">
          Italic
        </text>
        <text fontSize={t().fontSize} color={t().text} fontFamily="serif">
          Serif family
        </text>
        <text fontSize={t().fontSize} color={t().text} fontFamily="monospace" letterSpacing={1}>
          Monospace spaced
        </text>
        <text fontSize={t().fontSize} color={t().text} textDecoration="underline">
          Underline
        </text>
        <text fontSize={t().fontSize} color={t().text} textDecoration="line-through">
          Strike
        </text>
        <text fontSize={t().fontSize} color={t().text} textDecoration="overline">
          Overline
        </text>
        <button
          onPress={() => setClicks((n) => n + 1)}
          background={t().primary}
          fontSize={t().fontSize}
          padding={{ top: 0, right: 15, bottom: 0, left: 15 }}
          height={32}
          radius={t().borderRadius}
        >
          <text fontSize={t().fontSize} color={t().white} fontFamily="monospace" fontStyle="italic" fontWeight={600}>
            Styled child
          </text>
        </button>
      </Flex>

      <Flex gap={16} align="center">
        <view
          width={180}
          height={104}
          align="center"
          justify="center"
          background={t().fillQuaternary}
          radius={t().borderRadiusLG}
        >
          <image src={imageSrc} width={170} height={96} fit="contain" />
        </view>
        <view
          width={180}
          height={104}
          align="center"
          justify="center"
          background={t().fillQuaternary}
          radius={t().borderRadiusLG}
        >
          <image src={imageSrc} width={170} height={96} fit="cover" />
        </view>
        <view direction="column" gap={6} justify="center" grow={1}>
          <text fontSize={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
            image supports contain / cover / fill and intrinsic sizing.
          </text>
          <text fontSize={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
            Source: {imageSrc}
          </text>
        </view>
      </Flex>

      <Flex gap={16} align="start">
        <view direction="column" gap={8} width={220}>
          <view direction="row" gap={8}>
            <button
              ref={(node) => {
                overlayAnchor = node;
              }}
              onPress={() => setOverlayOpen(!overlayOpen())}
              background={t().bgContainer}
              hoverBackground={t().bgTextHover}
              activeBackground={t().bgTextActive}
              color={t().text}
              fontSize={t().fontSize}
              padding={{ top: 0, right: 15, bottom: 0, left: 15 }}
              height={32}
              radius={t().borderRadius}
              border={{ width: 1, color: t().border }}
            >
              Show overlay
            </button>
          </view>
          <text fontSize={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
            overlay is anchored to the button and dismissed by clicking outside.
          </text>
          <overlay
            open={overlayOpen()}
            anchor={() => overlayAnchor}
            placement="below"
            offset={4}
            onDismiss={() => setOverlayOpen(false)}
            background={t().bgElevated}
            padding={12}
            gap={4}
            width={220}
            radius={t().borderRadiusLG}
            border={{ width: 1, color: t().borderSecondary }}
          >
            <view direction="column" gap={4}>
              <text fontSize={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
                Anchored overlay
              </text>
              <text fontSize={t().fontSizeSM} color={t().textSecondary} lineHeight={t().lineHeightSM}>
                Independent layer rendered above content.
              </text>
            </view>
          </overlay>
        </view>

        <view direction="column" gap={6} grow={1}>
          <text fontSize={t().fontSizeSM} color={t().textSecondary} lineHeight={t().lineHeightSM}>
            scroll (vertical)
          </text>
          <scroll height={96} padding={8} gap={4} background={t().fillQuaternary} radius={t().borderRadius}>
            <For each={[1, 2, 3, 4, 5, 6, 7]}>
              {(i) => (
                <text fontSize={t().fontSizeSM} color={t().text} lineHeight={t().lineHeightSM}>
                  Scrollable row {i}
                </text>
              )}
            </For>
          </scroll>
        </view>
      </Flex>
    </Panel>
  );
}
