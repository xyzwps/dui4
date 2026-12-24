import { createSignal } from "solid-js";
import { Button, Flex, Progress } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function ProgressPage() {
  const [progress, setProgress] = createSignal(42);

  return (
    <Panel>
      <Flex gap={16} align="center">
        <Progress percent={progress()} grow={1} />
        <Button size="small" onClick={() => setProgress((p) => Math.max(0, p - 10))}>
          -10
        </Button>
        <Button size="small" onClick={() => setProgress((p) => Math.min(100, p + 10))}>
          +10
        </Button>
      </Flex>
      <Flex gap={16}>
        <Progress percent={100} status="success" grow={1} />
        <Progress percent={40} status="exception" grow={1} />
      </Flex>
    </Panel>
  );
}
