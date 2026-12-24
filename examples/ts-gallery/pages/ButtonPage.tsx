import { antdTheme, Button, Flex, Space } from "@dui4/ui";
import { createSignal } from "solid-js";
import { Panel } from "../components/Panel";

export function ButtonPage() {
  const t = () => antdTheme();
  const [clicks, setClicks] = createSignal(0);

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Space size="middle">
          <Button type="primary">Primary</Button>
          <Button>Default</Button>
          <Button type="dashed">Dashed</Button>
          <Button type="text">Text</Button>
          <Button type="link">Link</Button>
        </Space>
        <Space size="middle">
          <Button type="primary" danger>
            Danger
          </Button>
          <Button danger>Danger default</Button>
          <Button type="primary" disabled>
            Disabled primary
          </Button>
          <Button disabled>Disabled default</Button>
          <Button type="text" disabled>
            Disabled text
          </Button>
        </Space>
        <Space size="middle">
          <Button size="small">Small</Button>
          <Button>Middle</Button>
          <Button size="large">Large</Button>
          <Button
            type="primary"
            icon={
              <text fontSize={14} color={t().white}>
                +
              </text>
            }
          >
            With icon
          </Button>
          <Button onClick={() => setClicks((n) => n + 1)}>{`Clicks: ${clicks()}`}</Button>
        </Space>
        <Button type="primary" block>
          Block button
        </Button>
      </Flex>
    </Panel>
  );
}
