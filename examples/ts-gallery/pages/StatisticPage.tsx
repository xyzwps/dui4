import { antdTheme, Flex, Statistic } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function StatisticPage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex gap={40}>
        <Statistic title="Active users" value={112893} />
        <Statistic title="Account balance" value={13222.5} precision={2} prefix="¥" />
        <Statistic title="Growth" value={18.6} precision={1} suffix="%" valueColor={t().success} />
        <Statistic title="Failures" value={3} suffix="items" valueColor={t().error} />
      </Flex>
    </Panel>
  );
}
