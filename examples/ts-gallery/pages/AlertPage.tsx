import { Alert } from "@dui4/ui";
import { Panel } from "../components/Panel";

export function AlertPage() {
  return (
    <Panel>
      <Alert
        type="info"
        showIcon
        message="Informational notice"
        description="Ant Design components are assembled from dui4 built-in primitives."
      />
      <Alert type="success" showIcon message="Operation completed successfully." />
      <Alert type="warning" showIcon message="This is a warning message." />
      <Alert
        type="error"
        showIcon
        message="Something went wrong."
        description="Please check the details and try again."
      />
    </Panel>
  );
}
