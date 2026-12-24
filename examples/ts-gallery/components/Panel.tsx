import { Card, Flex } from "@dui4/ui";
import type { Element as SolidElement } from "solid-js";

export function Panel(props: { children?: SolidElement }) {
  return (
    <Card>
      <Flex vertical gap={16}>
        {props.children}
      </Flex>
    </Card>
  );
}
