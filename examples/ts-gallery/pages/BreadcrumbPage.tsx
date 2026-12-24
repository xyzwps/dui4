import { createSignal } from "solid-js";
import { Breadcrumb, Flex, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function BreadcrumbPage() {
  const [last, setLast] = createSignal("none");

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Breadcrumb
          items={[
            { title: "Home", onClick: () => setLast("Home") },
            { title: "Components", onClick: () => setLast("Components") },
            { title: "Breadcrumb" },
          ]}
        />
        <Breadcrumb items={[{ title: "Home" }, { title: "Data Display" }, { title: "Tag" }]} />
        <Typography.Text type="secondary">{`Last clicked: ${last()}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}
