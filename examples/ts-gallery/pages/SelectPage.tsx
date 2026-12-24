import { createSignal } from "solid-js";
import { Flex, Select, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function SelectPage() {
  const [plane, setPlane] = createSignal<string | null>("ant");

  return (
    <Panel>
      <Flex gap={16} align="center">
        <Select
          value={plane()}
          onChange={(value) => setPlane(String(value))}
          options={[
            { label: "Ant Design", value: "ant" },
            { label: "Dui4 Native", value: "dui4" },
            { label: "Solid Renderer", value: "solid" },
            { label: "Disabled option", value: "off", disabled: true },
          ]}
        />
        <Select
          value={null}
          placeholder="Small select"
          size="small"
          options={[
            { label: "One", value: 1 },
            { label: "Two", value: 2 },
          ]}
          onChange={(value) => setPlane(String(value))}
        />
        <Select
          value={null}
          placeholder="Disabled select"
          disabled
          options={[{ label: "Unavailable", value: "x" }]}
        />
        <Typography.Text type="secondary">{`Selected: ${plane() ?? "none"}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}
