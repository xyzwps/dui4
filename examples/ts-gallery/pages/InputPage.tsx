import { createSignal } from "solid-js";
import { Flex, Input, Typography } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function InputPage() {
  const [name, setName] = createSignal("");
  const [bio, setBio] = createSignal("");

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Flex gap={12} align="center">
          <Input value={name()} size="small" placeholder="Small input" width={180} onChange={setName} />
          <Input value={name()} placeholder="Middle input" width={200} onChange={setName} />
          <Input value={name()} size="large" placeholder="Large input" width={220} onChange={setName} />
          <Input value="" status="error" placeholder="Error status" width={180} />
        </Flex>
        <Input.TextArea
          value={bio()}
          placeholder="TextArea: Enter inserts a newline, Ctrl+Enter submits"
          height={96}
          onChange={setBio}
          onSubmit={(text) => setName(text.split("\n")[0] ?? "")}
        />
        <Typography.Text type="secondary" size="small">
          {`Characters: ${bio().length}`}
        </Typography.Text>
      </Flex>
    </Panel>
  );
}
