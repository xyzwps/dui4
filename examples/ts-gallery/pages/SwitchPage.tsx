import { Flex, Switch, Typography } from "@dui4/ui";
import { createSignal } from "solid-js";
import { Panel } from "../components/Panel";

export function SwitchPage() {
  const [switched, setSwitched] = createSignal(true);

  return (
    <Panel>
      <Flex gap={16} align="center">
        <Switch checked={switched()} onChange={setSwitched} />
        <Switch checked={switched()} size="small" onChange={setSwitched} />
        <Switch checked disabled />
        <Typography.Text type="secondary">{switched() ? "on" : "off"}</Typography.Text>
      </Flex>
    </Panel>
  );
}
