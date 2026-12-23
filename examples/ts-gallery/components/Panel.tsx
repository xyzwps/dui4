import type { Element as SolidElement } from "solid-js";
import { Card, Flex } from "@nui/ui";

export function Panel(props: { children?: SolidElement }) {
  return (
    <Card>
      <Flex vertical gap={16}>
        {props.children}
      </Flex>
    </Card>
  );
}
