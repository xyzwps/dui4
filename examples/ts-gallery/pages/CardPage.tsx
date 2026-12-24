import { Card, Flex, Typography } from "@dui4/ui";

export function CardPage() {
  return (
    <Flex gap={16} align="start">
      <Card title="Default card" extra="Extra" width={260}>
        <Typography.Paragraph>
          Cards group related content in a bordered container with an optional header.
        </Typography.Paragraph>
      </Card>
      <Card title="Small card" size="small" width={240}>
        <Typography.Text type="secondary">Compact padding for dense layouts.</Typography.Text>
      </Card>
      <Card title="Borderless" variant="borderless" width={220}>
        <Typography.Text type="secondary">No outline, container background only.</Typography.Text>
      </Card>
    </Flex>
  );
}
