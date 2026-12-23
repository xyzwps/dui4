import { existsSync } from "node:fs";
import { For, Show, createSignal, type Element as SolidElement } from "solid-js";
import { mount, setTheme, type SolidNode } from "@nui/solid";
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Divider,
  Flex,
  Input,
  Progress,
  Radio,
  Select,
  Space,
  Statistic,
  Switch,
  Tabs,
  Tag,
  Typography,
  antdTheme,
  setAntdTheme,
} from "@nui/ui";

const imageSrc =
  ["assets/nui-demo.png", "examples/ts-gallery/assets/nui-demo.png"].find((p) => existsSync(p)) ??
  "assets/nui-demo.png";

function Panel(props: { children?: SolidElement }) {
  return (
    <Card>
      <Flex vertical gap={16}>
        {props.children}
      </Flex>
    </Card>
  );
}

function PrimitivesPage() {
  const t = () => antdTheme();
  const [clicks, setClicks] = createSignal(0);
  const [name, setName] = createSignal("");
  const [overlayOpen, setOverlayOpen] = createSignal(false);
  let overlayAnchor: SolidNode | undefined;

  return (
    <Panel>
      <Flex gap={12} align="center">
        <view direction="row" align="center" gap={12}>
          <text sizePx={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
            Built-in button pressed {clicks()} times
          </text>
          <button
            onPress={() => setClicks((n) => n + 1)}
            background={t().primary}
            color={t().white}
            sizePx={t().fontSize}
            padding={{ top: 0, right: 15, bottom: 0, left: 15 }}
            height={32}
            radius={t().borderRadius}
          >
            Press me
          </button>
        </view>
        <input
          value={name()}
          placeholder="Type your name…"
          width={220}
          height={32}
          sizePx={t().fontSize}
          color={t().text}
          placeholderColor={t().textPlaceholder}
          background={t().bgContainer}
          caretColor={t().primary}
          padding={{ top: 4, right: 11, bottom: 4, left: 11 }}
          radius={t().borderRadius}
          border={{ width: 1, color: t().border }}
          focusBorder={t().primary}
          onChange={(text) => setName(text)}
        />
        <text sizePx={t().fontSize} color={t().textSecondary} lineHeight={t().lineHeight}>
          {name() ? `Hello, ${name()}!` : "Your name appears here"}
        </text>
      </Flex>

      <Flex gap={16} align="center">
        <view
          width={180}
          height={104}
          align="center"
          justify="center"
          background={t().fillQuaternary}
          radius={t().borderRadiusLG}
        >
          <image src={imageSrc} width={170} height={96} fit="contain" />
        </view>
        <view
          width={180}
          height={104}
          align="center"
          justify="center"
          background={t().fillQuaternary}
          radius={t().borderRadiusLG}
        >
          <image src={imageSrc} width={170} height={96} fit="cover" />
        </view>
        <view direction="column" gap={6} justify="center" grow={1}>
          <text sizePx={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
            image supports contain / cover / fill and intrinsic sizing.
          </text>
          <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
            Source: {imageSrc}
          </text>
        </view>
      </Flex>

      <Flex gap={16} align="start">
        <view direction="column" gap={8} width={220}>
          <view direction="row" gap={8}>
            <button
              ref={(node) => {
                overlayAnchor = node;
              }}
              onPress={() => setOverlayOpen(!overlayOpen())}
              background={t().bgContainer}
              hoverBackground={t().bgTextHover}
              activeBackground={t().bgTextActive}
              color={t().text}
              sizePx={t().fontSize}
              padding={{ top: 0, right: 15, bottom: 0, left: 15 }}
              height={32}
              radius={t().borderRadius}
              border={{ width: 1, color: t().border }}
            >
              Show overlay
            </button>
          </view>
          <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
            overlay is anchored to the button and dismissed by clicking outside.
          </text>
          <overlay
            open={overlayOpen()}
            anchor={() => overlayAnchor}
            placement="below"
            offset={4}
            onDismiss={() => setOverlayOpen(false)}
            background={t().bgElevated}
            padding={12}
            gap={4}
            width={220}
            radius={t().borderRadiusLG}
            border={{ width: 1, color: t().borderSecondary }}
          >
            <view direction="column" gap={4}>
              <text sizePx={t().fontSize} color={t().text} lineHeight={t().lineHeight}>
                Anchored overlay
              </text>
              <text sizePx={t().fontSizeSM} color={t().textSecondary} lineHeight={t().lineHeightSM}>
                Independent layer rendered above content.
              </text>
            </view>
          </overlay>
        </view>

        <view direction="column" gap={6} grow={1}>
          <text sizePx={t().fontSizeSM} color={t().textSecondary} lineHeight={t().lineHeightSM}>
            scroll (vertical)
          </text>
          <scroll
            height={96}
            padding={8}
            gap={4}
            background={t().fillQuaternary}
            radius={t().borderRadius}
          >
            <For each={[1, 2, 3, 4, 5, 6, 7]}>
              {(i) => (
                <text sizePx={t().fontSizeSM} color={t().text} lineHeight={t().lineHeightSM}>
                  Scrollable row {i}
                </text>
              )}
            </For>
          </scroll>
        </view>
      </Flex>
    </Panel>
  );
}

function TypographyPage() {
  const t = () => antdTheme();
  const [links, setLinks] = createSignal(0);

  return (
    <Panel>
      <Flex vertical gap={8}>
        <Typography.Title level={2}>Heading 2</Typography.Title>
        <Typography.Title level={3}>Heading 3</Typography.Title>
        <Typography.Title level={4}>Heading 4</Typography.Title>
        <Typography.Paragraph>
          Paragraph text uses the default body style and wraps inside the available width. Build
          interfaces with Ant Design tokens for colors, spacing, radius, and typography.
        </Typography.Paragraph>
        <Space>
          <Typography.Text>Default text</Typography.Text>
          <Typography.Text type="secondary">Secondary</Typography.Text>
          <Typography.Text type="success">Success</Typography.Text>
          <Typography.Text type="warning">Warning</Typography.Text>
          <Typography.Text type="danger">Danger</Typography.Text>
          <Typography.Text type="info">Info</Typography.Text>
          <Typography.Text strong>Strong</Typography.Text>
          <Typography.Text disabled>Disabled</Typography.Text>
        </Space>
        <Space>
          <Typography.Link onClick={() => setLinks((n) => n + 1)}>Link</Typography.Link>
          <Typography.Link type="danger" onClick={() => setLinks((n) => n + 1)}>
            Danger link
          </Typography.Link>
          <Typography.Link type="success">Success link</Typography.Link>
          <Typography.Link disabled>Disabled link</Typography.Link>
          <Typography.Text type="secondary">{`Link clicks: ${links()}`}</Typography.Text>
        </Space>
      </Flex>
    </Panel>
  );
}

function ButtonPage() {
  const t = () => antdTheme();
  const [clicks, setClicks] = createSignal(0);

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Space size="middle">
          <Button type="primary">Primary</Button>
          <Button>Default</Button>
          <Button type="dashed">Dashed</Button>
          <Button type="text">Text</Button>
          <Button type="link">Link</Button>
        </Space>
        <Space size="middle">
          <Button type="primary" danger>
            Danger
          </Button>
          <Button danger>Danger default</Button>
          <Button type="primary" disabled>
            Disabled primary
          </Button>
          <Button disabled>Disabled default</Button>
          <Button type="text" disabled>
            Disabled text
          </Button>
        </Space>
        <Space size="middle">
          <Button size="small">Small</Button>
          <Button>Middle</Button>
          <Button size="large">Large</Button>
          <Button
            type="primary"
            icon={
              <text sizePx={14} color={t().white}>
                +
              </text>
            }
          >
            With icon
          </Button>
          <Button onClick={() => setClicks((n) => n + 1)}>{`Clicks: ${clicks()}`}</Button>
        </Space>
        <Button type="primary" block>
          Block button
        </Button>
      </Flex>
    </Panel>
  );
}

function FlexPage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Flex
          justify="space-between"
          align="center"
          padding={12}
          background={t().fillQuaternary}
          radius={t().borderRadius}
        >
          <text sizePx={t().fontSize} color={t().text}>
            Flex space-between
          </text>
          <Space size="small">
            <Tag color="primary">left</Tag>
            <Tag color="primary">center</Tag>
            <Tag color="primary">right</Tag>
          </Space>
        </Flex>
        <Flex gap={12} align="center" padding={12} background={t().fillQuaternary} radius={t().borderRadius}>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              1
            </text>
          </view>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              2
            </text>
          </view>
          <view
            width={48}
            height={36}
            direction="row"
            align="center"
            justify="center"
            background={t().primaryBg}
            radius={t().borderRadius}
          >
            <text sizePx={t().fontSize} color={t().primary}>
              3
            </text>
          </view>
          <text sizePx={t().fontSize} color={t().textSecondary}>
            gap = 12
          </text>
        </Flex>
        <Flex
          vertical
          gap={6}
          padding={12}
          background={t().fillQuaternary}
          radius={t().borderRadius}
        >
          <text sizePx={t().fontSize} color={t().text}>
            Vertical flex item 1
          </text>
          <text sizePx={t().fontSize} color={t().text}>
            Vertical flex item 2
          </text>
        </Flex>
      </Flex>
    </Panel>
  );
}

function SpacePage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Space size="small">
          <Button size="small">Small A</Button>
          <Button size="small">Small B</Button>
          <Button size="small">Small C</Button>
        </Space>
        <Space size="middle">
          <Button size="small">Middle A</Button>
          <Button size="small">Middle B</Button>
          <Button size="small">Middle C</Button>
        </Space>
        <Space size="large">
          <Button size="small">Large A</Button>
          <Button size="small">Large B</Button>
          <Button size="small">Large C</Button>
        </Space>
        <Space direction="vertical" size="small" align="start">
          <Tag>Stacked 1</Tag>
          <Tag>Stacked 2</Tag>
          <Tag>Stacked 3</Tag>
        </Space>
        <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          space sizes: small · middle · large, plus vertical direction
        </text>
      </Flex>
    </Panel>
  );
}

function DividerPage() {
  const t = () => antdTheme();

  return (
    <Panel>
      <Flex vertical gap={4}>
        <Typography.Text>Section above</Typography.Text>
        <Divider />
        <Typography.Text>Section below</Typography.Text>
        <Divider orientation="left">Left aligned</Divider>
        <Divider orientation="right">Right aligned</Divider>
        <Flex align="center" gap={8}>
          <Typography.Text>Item A</Typography.Text>
          <Divider type="vertical" height={14} margin={0} />
          <Typography.Text>Item B</Typography.Text>
          <Divider type="vertical" height={14} margin={0} />
          <Typography.Text>Item C</Typography.Text>
        </Flex>
        <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          horizontal, labelled, and vertical dividers
        </text>
      </Flex>
    </Panel>
  );
}

function BreadcrumbPage() {
  const [last, setLast] = createSignal("none");

  return (
    <Panel>
      <Flex vertical gap={12}>
        <Breadcrumb
          items={[
            { title: "Home", onClick: () => setLast("Home") },
            { title: "Components", onClick: () => setLast("Components") },
            { title: "Breadcrumb" },
          ]}
        />
        <Breadcrumb items={[{ title: "Home" }, { title: "Data Display" }, { title: "Tag" }]} />
        <Typography.Text type="secondary">{`Last clicked: ${last()}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}

function TabsPage() {
  const t = () => antdTheme();
  const [activeTab, setActiveTab] = createSignal("overview");

  return (
    <Panel>
      <Tabs
        activeKey={activeTab()}
        onChange={setActiveTab}
        items={[
          {
            key: "overview",
            label: "Overview",
            children: (
              <Typography.Paragraph>
                Tabs switch panels locally without leaving the page. The header underline tracks the
                active key.
              </Typography.Paragraph>
            ),
          },
          {
            key: "tokens",
            label: "Tokens",
            children: (
              <Space>
                <Tag color="primary">{`primary ${t().primary}`}</Tag>
                <Tag color="success">{`success ${t().success}`}</Tag>
                <Tag color="warning">{`warning ${t().warning}`}</Tag>
                <Tag color="error">{`error ${t().error}`}</Tag>
              </Space>
            ),
          },
          {
            key: "api",
            label: "API",
            children: (
              <Typography.Paragraph>
                Components are exported from @nui/ui and accept Ant Design style props while
                rendering to nui primitives.
              </Typography.Paragraph>
            ),
          },
          {
            key: "disabled",
            label: "Disabled",
            disabled: true,
          },
        ]}
      />
    </Panel>
  );
}

function CheckboxPage() {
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

function InputPage() {
  const t = () => antdTheme();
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

function RadioPage() {
  const [radio, setRadio] = createSignal("ant");

  return (
    <Panel>
      <Flex gap={24} align="center">
        <Radio.Group
          value={radio()}
          onChange={(value) => setRadio(String(value))}
          options={[
            { label: "Ant", value: "ant" },
            { label: "Nui", value: "nui" },
            { label: "Disabled", value: "off", disabled: true },
          ]}
        />
        <Typography.Text type="secondary">{`Selected: ${radio()}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}

function SelectPage() {
  const [plane, setPlane] = createSignal<string | null>("ant");

  return (
    <Panel>
      <Flex gap={16} align="center">
        <Select
          value={plane()}
          onChange={(value) => setPlane(String(value))}
          options={[
            { label: "Ant Design", value: "ant" },
            { label: "Nui Native", value: "nui" },
            { label: "Solid Renderer", value: "solid" },
            { label: "Disabled option", value: "off", disabled: true },
          ]}
        />
        <Select
          value={null}
          placeholder="Small select"
          size="small"
          options={[
            { label: "One", value: 1 },
            { label: "Two", value: 2 },
          ]}
          onChange={(value) => setPlane(String(value))}
        />
        <Select
          value={null}
          placeholder="Disabled select"
          disabled
          options={[{ label: "Unavailable", value: "x" }]}
        />
        <Typography.Text type="secondary">{`Selected: ${plane() ?? "none"}`}</Typography.Text>
      </Flex>
    </Panel>
  );
}

function SwitchPage() {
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

function CardPage() {
  return (
    <Flex gap={16} align="start">
      <Card title="Default card" extra="Extra" width={260}>
        <Typography.Paragraph>
          Cards group related content in a bordered container with an optional header.
        </Typography.Paragraph>
      </Card>
      <Card title="Small card" size="small" width={240}>
        <Typography.Text type="secondary">Compact padding for dense layouts.</Typography.Text>
      </Card>
      <Card title="Borderless" variant="borderless" width={220}>
        <Typography.Text type="secondary">No outline, container background only.</Typography.Text>
      </Card>
    </Flex>
  );
}

function StatisticPage() {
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

function TagPage() {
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

function AlertPage() {
  return (
    <Panel>
      <Alert
        type="info"
        showIcon
        message="Informational notice"
        description="Ant Design components are assembled from nui built-in primitives."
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

function ProgressPage() {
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

type Page = {
  key: string;
  title: string;
  group: string;
  description: string;
  content: () => SolidElement;
};

type PageGroup = {
  label: string;
  pages: Page[];
};

const pageGroups: PageGroup[] = [
  {
    label: "Primitives",
    pages: [
      {
        key: "primitives",
        title: "Built-in primitives",
        group: "Primitives",
        description:
          "The seven built-in nodes — view, text, button, input, image, scroll, overlay — that every @nui/ui component is assembled from.",
        content: () => <PrimitivesPage />,
      },
    ],
  },
  {
    label: "General",
    pages: [
      {
        key: "button",
        title: "Button",
        group: "General",
        description:
          "Trigger actions with primary, default, dashed, text, and link styles across sizes and states.",
        content: () => <ButtonPage />,
      },
      {
        key: "typography",
        title: "Typography",
        group: "General",
        description: "Text hierarchy, semantic color types, emphasis, and links.",
        content: () => <TypographyPage />,
      },
    ],
  },
  {
    label: "Layout",
    pages: [
      {
        key: "flex",
        title: "Flex",
        group: "Layout",
        description: "Arrange items in rows or columns with gap, alignment, and justification.",
        content: () => <FlexPage />,
      },
      {
        key: "space",
        title: "Space",
        group: "Layout",
        description: "Set consistent spacing between inline or stacked elements.",
        content: () => <SpacePage />,
      },
      {
        key: "divider",
        title: "Divider",
        group: "Layout",
        description: "Separate content with horizontal or vertical lines, optionally with a label.",
        content: () => <DividerPage />,
      },
    ],
  },
  {
    label: "Navigation",
    pages: [
      {
        key: "breadcrumb",
        title: "Breadcrumb",
        group: "Navigation",
        description: "Show the current location within a hierarchy of levels.",
        content: () => <BreadcrumbPage />,
      },
      {
        key: "tabs",
        title: "Tabs",
        group: "Navigation",
        description:
          "Switch between local panels while keeping the surrounding page in place.",
        content: () => <TabsPage />,
      },
    ],
  },
  {
    label: "Data Entry",
    pages: [
      {
        key: "checkbox",
        title: "Checkbox",
        group: "Data Entry",
        description: "Select one or more options from a set.",
        content: () => <CheckboxPage />,
      },
      {
        key: "input",
        title: "Input",
        group: "Data Entry",
        description: "Single-line and multi-line text entry with sizes and validation status.",
        content: () => <InputPage />,
      },
      {
        key: "radio",
        title: "Radio",
        group: "Data Entry",
        description: "Choose a single option from a mutually exclusive group.",
        content: () => <RadioPage />,
      },
      {
        key: "select",
        title: "Select",
        group: "Data Entry",
        description: "Pick one option from an anchored dropdown list.",
        content: () => <SelectPage />,
      },
      {
        key: "switch",
        title: "Switch",
        group: "Data Entry",
        description: "Toggle a setting between on and off states.",
        content: () => <SwitchPage />,
      },
    ],
  },
  {
    label: "Data Display",
    pages: [
      {
        key: "card",
        title: "Card",
        group: "Data Display",
        description: "Group related content and actions in a bordered container.",
        content: () => <CardPage />,
      },
      {
        key: "statistic",
        title: "Statistic",
        group: "Data Display",
        description: "Display a prominent numeric value with a title, prefix, and suffix.",
        content: () => <StatisticPage />,
      },
      {
        key: "tag",
        title: "Tag",
        group: "Data Display",
        description: "Label categories or attributes, with closable and colored variants.",
        content: () => <TagPage />,
      },
    ],
  },
  {
    label: "Feedback",
    pages: [
      {
        key: "alert",
        title: "Alert",
        group: "Feedback",
        description: "Highlight informational, success, warning, or error messages.",
        content: () => <AlertPage />,
      },
      {
        key: "progress",
        title: "Progress",
        group: "Feedback",
        description: "Show completion progress with normal, success, and exception states.",
        content: () => <ProgressPage />,
      },
    ],
  },
];

const allPages = pageGroups.flatMap((group) => group.pages);

function findPage(key: string): Page {
  return allPages.find((page) => page.key === key) ?? allPages[0];
}

function PageOutlet(props: { page: Page }) {
  return props.page.content();
}

function Sidebar(props: {
  active: string;
  dark: boolean;
  onSelect: (key: string) => void;
  onToggleMode: () => void;
}) {
  const t = () => antdTheme();

  return (
    <view direction="column" width={224} height="100%" background={t().bgContainer}>
      <view direction="column" gap={4} padding={{ top: 18, right: 16, bottom: 14, left: 16 }}>
        <view direction="row" align="center" gap={8}>
          <text sizePx={16} weight={600} color={t().heading} lineHeight={24} wrap={false}>
            nui · UI
          </text>
          <Tag color="primary">alpha.3</Tag>
        </view>
        <text sizePx={t().fontSizeSM} color={t().textTertiary} lineHeight={t().lineHeightSM}>
          Ant Design Gallery
        </text>
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />

      <scroll
        grow={1}
        width="100%"
        padding={{ top: 8, right: 10, bottom: 8, left: 10 }}
        background={t().bgContainer}
      >
        <For each={pageGroups}>
          {(group) => (
            <view direction="column" gap={4} margin={{ top: 6, bottom: 6 }}>
              <view padding={{ top: 4, right: 8, bottom: 4, left: 8 }}>
                <text
                  sizePx={12}
                  weight={600}
                  color={t().textTertiary}
                  lineHeight={18}
                  wrap={false}
                >
                  {group.label}
                </text>
              </view>
              <For each={group.pages}>
                {(page) => {
                  const active = () => props.active === page.key;
                  return (
                    <button
                      onPress={() => props.onSelect(page.key)}
                      width="100%"
                      height={32}
                      justify="start"
                      padding={{ top: 0, right: 10, bottom: 0, left: 10 }}
                      background={active() ? t().primaryBg : t().bgContainer}
                      hoverBackground={active() ? t().primaryBgHover : t().fillTertiary}
                      activeBackground={active() ? t().primaryBgHover : t().fillSecondary}
                      radius={t().borderRadius}
                    >
                      <text
                        sizePx={t().fontSize}
                        weight={active() ? 600 : 400}
                        color={active() ? t().primary : t().text}
                        lineHeight={t().lineHeight}
                        wrap={false}
                      >
                        {page.title}
                      </text>
                    </button>
                  );
                }}
              </For>
            </view>
          )}
        </For>
      </scroll>

      <view width="100%" height={1} background={t().borderSecondary} />
      <view padding={12}>
        <Button size="small" block onClick={props.onToggleMode}>
          {props.dark ? "Switch to light" : "Switch to dark"}
        </Button>
      </view>
    </view>
  );
}

function App() {
  const t = () => antdTheme();
  const [dark, setDark] = createSignal(false);
  const [activeKey, setActiveKey] = createSignal("primitives");
  const activePage = () => findPage(activeKey());

  const toggleMode = () => {
    const next = dark() ? "light" : "dark";
    setDark(!dark());
    setTheme(next);
    setAntdTheme(next);
  };

  // A tiny explicit basis keeps wide page content from shrinking the sidebar.
  return (
    <view direction="row" width="100%" height="100%" background={t().bgLayout}>
      <Sidebar
        active={activeKey()}
        dark={dark()}
        onSelect={setActiveKey}
        onToggleMode={toggleMode}
      />
      <view width={1} height="100%" background={t().borderSecondary} />
      <view direction="column" grow={1} width={1} height="100%">
        <For each={[activePage()]}>
          {(page) => (
            <scroll
              grow={1}
              width="100%"
              padding={{ top: 28, right: 32, bottom: 32, left: 32 }}
              gap={20}
              background={t().bgLayout}
            >
              <view direction="column" gap={6} width="100%">
                <view direction="row" align="center" gap={10}>
                  <text sizePx={24} weight={600} color={t().heading} lineHeight={32} wrap={false}>
                    {page.title}
                  </text>
                  <Tag color="info">{page.group}</Tag>
                </view>
                <text
                  sizePx={t().fontSize}
                  color={t().textSecondary}
                  lineHeight={t().lineHeight}
                >
                  {page.description}
                </text>
              </view>
              <PageOutlet page={page} />
            </scroll>
          )}
        </For>
      </view>
    </view>
  );
}

mount(App, { title: "nui · Ant Design Gallery", width: 1120, height: 840 });
