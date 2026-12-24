import { useLocation, useNavigate } from "@dui4/router";
import { antdTheme, Button, Tag } from "@dui4/ui";
import { For } from "solid-js";
import { pageGroups } from "../pages";

export function Sidebar(props: { dark: boolean; onToggleMode: () => void }) {
  const t = () => antdTheme();
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <view direction="column" width={224} height="100%" background={t().bgContainer}>
      <view direction="column" gap={4} padding={{ top: 18, right: 16, bottom: 14, left: 16 }}>
        <view direction="row" align="center" gap={8}>
          <text fontSize={16} fontWeight={600} color={t().heading} lineHeight={24} wrap={false}>
            dui4 · UI
          </text>
          <Tag color="primary">alpha.11</Tag>
        </view>
        <text fontSize={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          Ant Design Gallery
        </text>
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />

      <scroll grow={1} width="100%" padding={{ top: 8, right: 10, bottom: 8, left: 10 }} background={t().bgContainer}>
        <For each={pageGroups}>
          {(group) => (
            <view direction="column" gap={4} margin={{ top: 6, bottom: 6 }}>
              <view padding={{ top: 4, right: 8, bottom: 4, left: 8 }}>
                <text fontSize={12} fontWeight={600} color={t().textTertiary} lineHeight={18} wrap={false}>
                  {group.label}
                </text>
              </view>
              <For each={group.pages}>
                {(page) => {
                  const active = () => location.pathname === `/${page.key}`;
                  return (
                    <button
                      onPress={() => navigate(`/${page.key}`)}
                      width="100%"
                      height={32}
                      justify="start"
                      padding={{ top: 0, right: 10, bottom: 0, left: 10 }}
                      background={{
                        normal: active() ? t().primaryBg : t().bgContainer,
                        hover: active() ? t().primaryBgHover : t().fillTertiary,
                        active: active() ? t().primaryBgHover : t().fillSecondary,
                      }}
                      radius={t().borderRadius}
                    >
                      <text
                        fontSize={t().fontSize}
                        fontWeight={active() ? 600 : 400}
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
