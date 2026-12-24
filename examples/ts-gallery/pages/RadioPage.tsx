import { createSignal } from "solid-js";
import { Flex, Radio, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function RadioPage() {
  const [radio, setRadio] = createSignal("ant");

  return (
    <Panel>
      <Flex gap={24} align="center">
        <Radio.Group
          value={radio()}
          onChange={(value) => setRadio(String(value))}
          options={[
            { label: "Ant", value: "ant" },
            { label: "Dui4", value: "dui4" },
            { label: "Disabled", value: "off", disabled: true },
          ]}
        />
        <Typography.Text type="secondary">{`Selected: ${radio()}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}
