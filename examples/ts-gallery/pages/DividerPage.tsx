import { antdTheme, Divider, Flex, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function DividerPage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={4}>
        <Typography.Text>Section above</Typography.Text>
        <Divider />
        <Typography.Text>Section below</Typography.Text>
        <Divider orientation="left">Left aligned</Divider>
        <Divider orientation="right">Right aligned</Divider>
        <Flex align="center" gap={8}>
          <Typography.Text>Item A</Typography.Text>
          <Divider type="vertical" height={14} margin={0} />
          <Typography.Text>Item B</Typography.Text>
          <Divider type="vertical" height={14} margin={0} />
          <Typography.Text>Item C</Typography.Text>
        </Flex>
        <text fontSize={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          horizontal, labelled, and vertical dividers
        </text>
      </Flex>
    </Panel>
  );
}
