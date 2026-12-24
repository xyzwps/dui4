import { createSignal } from "solid-js";
import { antdTheme, Space, Tabs, Tag, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function TabsPage() {
  const t = () => antdTheme();
  const [activeTab, setActiveTab] = createSignal("overview");

  return (
    <Panel>
      <Tabs
        activeKey={activeTab()}
        onChange={setActiveTab}
        items={[
          {
            key: "overview",
            label: "Overview",
            children: (
              <Typography.Paragraph>
                Tabs switch panels locally without leaving the page. The header underline tracks the
                active key.
              </Typography.Paragraph>
            ),
          },
          {
            key: "tokens",
            label: "Tokens",
            children: (
              <Space>
                <Tag color="primary">{`primary ${t().primary}`}</Tag>
                <Tag color="success">{`success ${t().success}`}</Tag>
                <Tag color="warning">{`warning ${t().warning}`}</Tag>
                <Tag color="error">{`error ${t().error}`}</Tag>
              </Space>
            ),
          },
          {
            key: "api",
            label: "API",
            children: (
              <Typography.Paragraph>
                Components are exported from @dui4/ui and accept Ant Design style props while
                rendering to dui4 primitives.
              </Typography.Paragraph>
            ),
          },
          {
            key: "disabled",
            label: "Disabled",
            disabled: true,
          },
        ]}
      />
    </Panel>
  );
}
