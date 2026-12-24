import { Checkbox, Flex } from "@dui4/ui";
import { createSignal } from "solid-js";
import { Panel } from "../components/Panel";

export function CheckboxPage() {
  const [checked, setChecked] = createSignal(true);

  return (
    <Panel>
      <Flex gap={24} align="center">
        <Checkbox checked={checked()} onChange={setChecked}>
          {`Checked: ${checked()}`}
        </Checkbox>
        <Checkbox checked disabled>
          Disabled checked
        </Checkbox>
        <Checkbox disabled>Disabled</Checkbox>
      </Flex>
    </Panel>
  );
}
