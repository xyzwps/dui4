import { antdTheme, Button, Flex, Space, Tag } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function SpacePage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Space size="small">
          <Button size="small">Small A</Button>
          <Button size="small">Small B</Button>
          <Button size="small">Small C</Button>
        </Space>
        <Space size="middle">
          <Button size="small">Middle A</Button>
          <Button size="small">Middle B</Button>
          <Button size="small">Middle C</Button>
        </Space>
        <Space size="large">
          <Button size="small">Large A</Button>
          <Button size="small">Large B</Button>
          <Button size="small">Large C</Button>
        </Space>
        <Space direction="vertical" size="small" align="start">
          <Tag>Stacked 1</Tag>
          <Tag>Stacked 2</Tag>
          <Tag>Stacked 3</Tag>
        </Space>
        <text fontSize={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          space sizes: small · middle · large, plus vertical direction
        </text>
      </Flex>
    </Panel>
  );
}
