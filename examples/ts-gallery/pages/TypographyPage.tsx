import { createSignal } from "solid-js";
import { antdTheme, Flex, Space, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function TypographyPage() {
  const t = () => antdTheme();
  const [links, setLinks] = createSignal(0);

  return (
    <Panel>
      <Flex vertical gap={8}>
        <Typography.Title level={2}>Heading 2</Typography.Title>
        <Typography.Title level={3}>Heading 3</Typography.Title>
        <Typography.Title level={4}>Heading 4</Typography.Title>
        <Typography.Paragraph>
          Paragraph text uses the default body style and wraps inside the available width. Build
          interfaces with Ant Design tokens for colors, spacing, radius, and typography.
        </Typography.Paragraph>
        <Space>
          <Typography.Text>Default text</Typography.Text>
          <Typography.Text type="secondary">Secondary</Typography.Text>
          <Typography.Text type="success">Success</Typography.Text>
          <Typography.Text type="warning">Warning</Typography.Text>
          <Typography.Text type="danger">Danger</Typography.Text>
          <Typography.Text type="info">Info</Typography.Text>
          <Typography.Text strong>Strong</Typography.Text>
          <Typography.Text disabled>Disabled</Typography.Text>
        </Space>
        <Space>
          <Typography.Link onClick={() => setLinks((n) => n + 1)}>Link</Typography.Link>
          <Typography.Link type="danger" onClick={() => setLinks((n) => n + 1)}>
            Danger link
          </Typography.Link>
          <Typography.Link type="success">Success link</Typography.Link>
          <Typography.Link disabled>Disabled link</Typography.Link>
          <Typography.Text type="secondary">{`Link clicks: ${links()}`}</Typography.Text>
        </Space>
      </Flex>
    </Panel>
  );
}
