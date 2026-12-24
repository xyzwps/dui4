import { For } from "solid-js";
import { antdTheme, Button, Tag } from "@dui4/ui";
import { pageGroups } from "../pages";

export function Sidebar(props: {
  active: string;
  dark: boolean;
  onSelect: (key: string) => void;
  onToggleMode: () => void;
}) {
  const t = () => antdTheme();

  return (
    <view direction="column" width={224} height="100%" background={t().bgContainer}>
      <view direction="column" gap={4} padding={{ top: 18, right: 16, bottom: 14, left: 16 }}>
        <view direction="row" align="center" gap={8}>
          <text sizePx={16} weight={600} color={t().heading} lineHeight={24} wrap={false}>
            dui4 · UI
          </text>
          <Tag color="primary">alpha.7</Tag>
        </view>
        <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          Ant Design Gallery
        </text>
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />

      <scroll
        grow={1}
        width="100%"
        padding={{ top: 8, right: 10, bottom: 8, left: 10 }}
        background={t().bgContainer}
      >
        <For each={pageGroups}>
          {(group) => (
            <view direction="column" gap={4} margin={{ top: 6, bottom: 6 }}>
              <view padding={{ top: 4, right: 8, bottom: 4, left: 8 }}>
                <text
                  sizePx={12}
                  weight={600}
                  color={t().textTertiary}
                  lineHeight={18}
                  wrap={false}
                >
                  {group.label}
                </text>
              </view>
              <For each={group.pages}>
                {(page) => {
                  const active = () => props.active === page.key;
                  return (
                    <button
                      onPress={() => props.onSelect(page.key)}
                      width="100%"
                      height={32}
                      justify="start"
                      padding={{ top: 0, right: 10, bottom: 0, left: 10 }}
                      background={active() ? t().primaryBg : t().bgContainer}
                      hoverBackground={active() ? t().primaryBgHover : t().fillTertiary}
                      activeBackground={active() ? t().primaryBgHover : t().fillSecondary}
                      radius={t().borderRadius}
                    >
                      <text
                        sizePx={t().fontSize}
                        weight={active() ? 600 : 400}
                        color={active() ? t().primary : t().text}
                        lineHeight={t().lineHeight}
                        wrap={false}
                      >
                        {page.title}
                      </text>
                    </button>
                  );
                }}
              </For>
            </view>
          )}
        </For>
      </scroll>

      <view width="100%" height={1} background={t().borderSecondary} />
      <view padding={12}>
        <Button size="small" block onClick={props.onToggleMode}>
          {props.dark ? "Switch to light" : "Switch to dark"}
        </Button>
      </view>
    </view>
  );
}
