import { For, createSignal } from "solid-js";
import { Button, Flex, Tag } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function TagPage() {
  const [tags, setTags] = createSignal(["Design", "Tokens", "Button"]);
  let tagSeq = 4;
  const addTag = () => setTags((current) => [...current, `Tag ${tagSeq++}`]);

  return (
    <Panel>
      <Flex gap={8} align="center">
        <For each={tags()}>
          {(tag) => (
            <Tag closable onClose={() => setTags((current) => current.filter((x) => x !== tag))}>
              {tag}
            </Tag>
          )}
        </For>
        <Button size="small" onClick={addTag}>
          + Add tag
        </Button>
      </Flex>
      <Flex gap={8} align="center">
        <Tag color="success">Success</Tag>
        <Tag color="warning">Warning</Tag>
        <Tag color="error">Error</Tag>
        <Tag color="info">Info</Tag>
        <Tag color="primary">Primary</Tag>
      </Flex>
    </Panel>
  );
}
