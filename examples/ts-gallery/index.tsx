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

function Section(props: { title: string; extra?: string; children?: SolidElement }) {
  return (
    <Card title={props.title} extra={props.extra}>
      <Flex vertical gap={16}>
        {props.children}
      </Flex>
    </Card>
  );
}

function App() {
  const t = () => antdTheme();
  const [dark, setDark] = createSignal(false);
  const [clicks, setClicks] = createSignal(0);
  const [name, setName] = createSignal("");
  const [bio, setBio] = createSignal("");
  const [checked, setChecked] = createSignal(true);
  const [radio, setRadio] = createSignal("ant");
  const [switched, setSwitched] = createSignal(true);
  const [plane, setPlane] = createSignal<string | null>("ant");
  const [progress, setProgress] = createSignal(42);
  const [activeTab, setActiveTab] = createSignal("overview");
  const [tags, setTags] = createSignal(["Design", "Tokens", "Button"]);
  let tagSeq = 4;
  const [overlayOpen, setOverlayOpen] = createSignal(false);
  let overlayAnchor: SolidNode | undefined;

  const toggleMode = () => {
    const next = dark() ? "light" : "dark";
    setDark(!dark());
    setTheme(next);
    setAntdTheme(next);
  };

  const addTag = () => {
    const next = `Tag ${tagSeq++}`;
    setTags((current) => [...current, next]);
  };

  return (
    <view
      direction="column"
      width="100%"
      height="100%"
      background={t().bgLayout}
    >
      <view
        direction="row"
        align="center"
        justify="space-between"
        height={56}
        padding={{ top: 0, right: 24, bottom: 0, left: 24 }}
        background={t().bgContainer}
      >
        <view direction="row" align="center" gap={10}>
          <text sizePx={18} weight={600} color={t().heading} lineHeight={26}>
            nui · Ant Design Gallery
          </text>
          <Tag color="primary">alpha.3</Tag>
        </view>
        <Button size="small" onClick={toggleMode}>
          {dark() ? "Switch to light" : "Switch to dark"}
        </Button>
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />

      <scroll grow={1} width="100%" padding={24} gap={20} background={t().bgLayout}>
        <Section title="Built-in primitives" extra="view · text · button · input · image · scroll · overlay">
          <Flex vertical gap={14}>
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
                    <text
                      sizePx={t().fontSizeSM}
                      color={t().textSecondary}
                      lineHeight={t().lineHeightSM}
                    >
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
          </Flex>
        </Section>

        <Section title="Typography" extra="Typography.Text / Title / Paragraph / Link">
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
              <Typography.Link onClick={() => setClicks((n) => n + 1)}>Link</Typography.Link>
              <Typography.Link type="danger" onClick={() => setClicks((n) => n + 1)}>
                Danger link
              </Typography.Link>
              <Typography.Link type="success">Success link</Typography.Link>
              <Typography.Link disabled>Disabled link</Typography.Link>
            </Space>
          </Flex>
        </Section>

        <Section title="Button" extra="types · sizes · danger · disabled · block · icon">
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
              <Button type="primary" icon={<text sizePx={14} color={t().white}>+</text>}>
                With icon
              </Button>
              <Button onClick={() => setClicks((n) => n + 1)}>
                {`Clicks: ${clicks()}`}
              </Button>
            </Space>
            <Button type="primary" block>
              Block button
            </Button>
          </Flex>
        </Section>

        <Section title="Layout" extra="Flex · Space · Divider">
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
            <Divider>Centered divider</Divider>
            <Flex align="center" gap={8}>
              <Typography.Text>Item A</Typography.Text>
              <Divider type="vertical" height={14} margin={0} />
              <Typography.Text>Item B</Typography.Text>
              <Divider type="vertical" height={14} margin={0} />
              <Typography.Text>Item C</Typography.Text>
            </Flex>
          </Flex>
        </Section>

        <Section title="Input" extra="Input · Input.TextArea · sizes · status">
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
              height={88}
              onChange={setBio}
              onSubmit={(text) => setName(text.split("\n")[0] ?? "")}
            />
            <Typography.Text type="secondary" size="small">
              {`Characters: ${bio().length}`}
            </Typography.Text>
          </Flex>
        </Section>

        <Section title="Select" extra="single select with anchored dropdown">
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
        </Section>

        <Section title="Checkbox · Radio · Switch" extra="selection controls">
          <Flex gap={24} align="center">
            <Checkbox checked={checked()} onChange={setChecked}>
              {`Checked: ${checked()}`}
            </Checkbox>
            <Checkbox checked disabled>
              Disabled checked
            </Checkbox>
            <Checkbox disabled>Disabled</Checkbox>
            <Radio.Group
              value={radio()}
              onChange={(value) => setRadio(String(value))}
              options={[
                { label: "Ant", value: "ant" },
                { label: "Nui", value: "nui" },
                { label: "Disabled", value: "off", disabled: true },
              ]}
            />
            <Flex gap={8} align="center">
              <Switch checked={switched()} onChange={setSwitched} />
              <Switch checked={switched()} size="small" onChange={setSwitched} />
              <Switch checked disabled />
            </Flex>
            <Typography.Text type="secondary">{`${radio()} · ${switched() ? "on" : "off"}`}</Typography.Text>
          </Flex>
        </Section>

        <Section title="Data display" extra="Breadcrumb · Statistic · Tag · Alert · Progress · Tabs">
          <Flex vertical gap={16}>
            <Breadcrumb
              items={[
                { title: "Home", onClick: () => setActiveTab("overview") },
                { title: "Components", onClick: () => setActiveTab("overview") },
                { title: "Data Display" },
              ]}
            />

            <Flex gap={40}>
              <Statistic title="Active users" value={112893} />
              <Statistic title="Account balance" value={13222.5} precision={2} prefix="¥" />
              <Statistic title="Growth" value={18.6} precision={1} suffix="%" valueColor={t().success} />
              <Statistic title="Failures" value={3} suffix="items" valueColor={t().error} />
            </Flex>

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
              <Tag color="success">Success</Tag>
              <Tag color="warning">Warning</Tag>
              <Tag color="error">Error</Tag>
              <Tag color="info">Info</Tag>
            </Flex>

            <Alert
              type="info"
              showIcon
              message="Informational notice"
              description="Ant Design components are assembled from nui built-in primitives."
            />
            <Alert type="success" showIcon message="Operation completed successfully." />
            <Alert type="warning" showIcon message="This is a warning message." />
            <Alert type="error" showIcon message="Something went wrong." description="Please check the details and try again." />

            <Flex gap={16} align="center">
              <Progress percent={progress()} grow={1} />
              <Button size="small" onClick={() => setProgress((p) => Math.max(0, p - 10))}>
                -10
              </Button>
              <Button size="small" onClick={() => setProgress((p) => Math.min(100, p + 10))}>
                +10
              </Button>
              <Flex width={200}>
                <Progress percent={100} status="success" />
              </Flex>
              <Flex width={200}>
                <Progress percent={40} status="exception" />
              </Flex>
            </Flex>

            <Tabs
              activeKey={activeTab()}
              onChange={setActiveTab}
              items={[
                {
                  key: "overview",
                  label: "Overview",
                  children: (
                    <Typography.Paragraph>
                      Tabs switch panels locally without leaving the page. The header underline tracks
                      the active key.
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
                      <Show when={dark()}>
                        <Tag color="info">dark mode</Tag>
                      </Show>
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
          </Flex>
        </Section>
      </scroll>
    </view>
  );
}

mount(App, { title: "nui · Ant Design Gallery", width: 1120, height: 840 });
