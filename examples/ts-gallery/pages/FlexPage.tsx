import { antdTheme, Flex, Space, Tag } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function FlexPage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Flex
          justify="space-between"
          align="center"
          padding={12}
          background={t().fillQuaternary}
          radius={t().borderRadius}
        >
          <text sizePx={t().fontSize} color={t().text}>
            Flex space-between
          </text>
          <Space size="small">
            <Tag color="primary">left</Tag>
            <Tag color="primary">center</Tag>
            <Tag color="primary">right</Tag>
          </Space>
        </Flex>
        <Flex gap={12} align="center" padding={12} background={t().fillQuaternary} radius={t().borderRadius}>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              1
            </text>
          </view>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              2
            </text>
          </view>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              3
            </text>
          </view>
          <text sizePx={t().fontSize} color={t().textSecondary}>
            gap = 12
          </text>
        </Flex>
        <Flex
          vertical
          gap={6}
          padding={12}
          background={t().fillQuaternary}
          radius={t().borderRadius}
        >
          <text sizePx={t().fontSize} color={t().text}>
            Vertical flex item 1
          </text>
          <text sizePx={t().fontSize} color={t().text}>
            Vertical flex item 2
          </text>
        </Flex>
      </Flex>
    </Panel>
  );
}
