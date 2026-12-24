import { beforeEach, expect, test } from "bun:test";
import type { ButtonSpec, InputSpec, NodeKind, OverlaySpec, ScrollSpec, TextSpec, TreeOp } from "@dui4/core/protocol";
import { toRgba } from "@dui4/core/spec";
import { setSystemTheme } from "@dui4/core/theme";
import { createSolidRenderer, type RendererSink, type SolidNode, type SolidRenderer } from "@dui4/solid/renderer";
import { createRoot, createSignal, flush, type Element as SolidElement } from "solid-js";
import {
  Alert,
  antdTheme,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Divider,
  darkAntdTheme,
  Flex,
  Input,
  lightAntdTheme,
  Progress,
  Radio,
  Select,
  Space,
  Statistic,
  Switch,
  setAntdTheme,
  Tabs,
  Tag,
  Typography,
} from "../src/index";

function makeSink() {
  const ops: TreeOp[] = [];
  const callbacks = new Map<number, (text: string, x?: number, y?: number) => void>();
  const sink: RendererSink = {
    registerCallback(nodeId, slot, handler) {
      const cid = (nodeId * 4 + slot) >>> 0;
      if (handler) callbacks.set(cid, handler);
      else callbacks.delete(cid);
      return handler ? cid : null;
    },
    releaseCallbacks(nodeId) {
      for (let slot = 0; slot < 4; slot++) callbacks.delete((nodeId * 4 + slot) >>> 0);
    },
    patch(batch) {
      ops.push(...batch);
    },
  };
  return { ops, callbacks, sink };
}

function mountTree(App: () => SolidElement): {
  cap: ReturnType<typeof makeSink>;
  inst: SolidRenderer;
  dispose: () => void;
} {
  const cap = makeSink();
  const inst = createSolidRenderer({ sink: cap.sink });
  let dispose!: () => void;
  createRoot((d) => {
    dispose = d;
    inst.renderer.render(() => App() as unknown as SolidNode, inst.root);
  });
  inst.flush();
  return { cap, inst, dispose };
}

type InsertOp = Extract<TreeOp, { type: "insert" }>;
type UpdateOp = Extract<TreeOp, { type: "update" }>;

function specOf(op: UpdateOp): unknown {
  return (op.node as { spec?: unknown }).spec;
}

function inserts(ops: TreeOp[]): InsertOp[] {
  return ops.filter((o): o is InsertOp => o.type === "insert");
}

function updates(ops: TreeOp[]): UpdateOp[] {
  return ops.filter((o): o is UpdateOp => o.type === "update");
}

function liveNodes(ops: TreeOp[]): Map<number, { parent: number | null; node: NodeKind }> {
  const nodes = new Map<number, { parent: number | null; node: NodeKind }>();
  const removeTree = (id: number): void => {
    nodes.delete(id);
    for (const [childId, entry] of [...nodes]) {
      if (entry.parent === id) removeTree(childId);
    }
  };
  for (const op of ops) {
    if (op.type === "insert") nodes.set(op.id, { parent: op.parent, node: op.node });
    else if (op.type === "update") {
      const current = nodes.get(op.id);
      if (current) nodes.set(op.id, { parent: current.parent, node: op.node });
    } else if (op.type === "move") {
      const current = nodes.get(op.id);
      if (current) nodes.set(op.id, { parent: op.parent, node: current.node });
    } else if (op.type === "remove") removeTree(op.id);
  }
  return nodes;
}

function liveTexts(ops: TreeOp[]): string[] {
  return [...liveNodes(ops).values()].flatMap(({ node }) => (node.type === "text" ? [node.spec.content] : []));
}

function liveViewHeights(ops: TreeOp[]): number[] {
  return [...liveNodes(ops).values()].flatMap(({ node }) =>
    node.type === "view" && node.spec.height.t === 1 ? [node.spec.height.v] : [],
  );
}

beforeEach(() => {
  setSystemTheme("dark");
  setAntdTheme("light");
});

test("theme signal switches between light and dark tokens", () => {
  expect(antdTheme().mode).toBe("light");
  expect(antdTheme().primary).toEqual(lightAntdTheme.primary);
  setAntdTheme("dark");
  flush();
  expect(antdTheme().mode).toBe("dark");
  expect(antdTheme().bgContainer).not.toEqual(lightAntdTheme.bgContainer);
  setAntdTheme("light");
  flush();
  expect(antdTheme().bgContainer).toEqual(lightAntdTheme.bgContainer);
});

test("setAntdTheme system follows the OS appearance", () => {
  setSystemTheme("light");
  setAntdTheme("system");
  flush();
  expect(antdTheme().mode).toBe("light");
  expect(antdTheme().bgContainer).toEqual(lightAntdTheme.bgContainer);

  setSystemTheme("dark");
  flush();
  expect(antdTheme().mode).toBe("dark");
  expect(antdTheme().bgContainer).toEqual(darkAntdTheme.bgContainer);

  setAntdTheme("light");
  setSystemTheme("light");
  setSystemTheme("dark");
  flush();
  expect(antdTheme().mode).toBe("light");
});

test("Button renders one child, fires onClick, and blocks clicks when disabled", () => {
  let clicks = 0;
  const { cap, inst, dispose } = mountTree(() => (
    <Flex>
      <Button onClick={() => clicks++}>Primary</Button>
      <Button type="primary" disabled onClick={() => clicks++}>
        Disabled
      </Button>
    </Flex>
  ));

  const buttons = inserts(cap.ops)
    .filter((o) => o.node.type === "button")
    .map((o) => o.node as { id: number; type: "button"; spec: ButtonSpec });
  expect(buttons).toHaveLength(2);

  const enabled = buttons.find((b) => typeof b.spec.on_press === "number")!;
  const disabled = buttons.find((b) => b.spec.on_press == null)!;
  expect(enabled.spec.background.normal).toEqual(toRgba(antdTheme().bgContainer));
  expect(enabled.spec.border_color!.normal).toEqual(toRgba(antdTheme().border));
  cap.callbacks.get(enabled.spec.on_press!)!();
  expect(clicks).toBe(1);
  expect(disabled.spec.background.normal).toEqual(toRgba(antdTheme().bgContainerDisabled));

  dispose();
  inst.dispose();
});

test("Input and TextArea expose onChange/onSubmit callbacks", () => {
  const changes: string[] = [];
  const submits: string[] = [];
  const { cap, inst, dispose } = mountTree(() => (
    <Flex vertical>
      <Input
        value=""
        placeholder="name"
        fontFamily="monospace"
        onChange={(text) => changes.push(`input:${text}`)}
        onPressEnter={(text) => submits.push(`input:${text}`)}
      />
      <Input.TextArea
        value=""
        placeholder="bio"
        fontFamily="monospace"
        onChange={(text) => changes.push(`area:${text}`)}
        onSubmit={(text) => submits.push(`area:${text}`)}
      />
    </Flex>
  ));

  const inputs = inserts(cap.ops)
    .filter((o) => o.node.type === "input")
    .map((o) => o.node as { id: number; type: "input"; spec: InputSpec });
  expect(inputs).toHaveLength(2);

  const [single, area] = inputs;
  expect(single!.spec.placeholder).toBe("name");
  expect(single!.spec.wrap).toBe(false);
  expect(single!.spec.font_family).toBe("monospace");
  expect(area!.spec.wrap).toBe(true);
  expect(area!.spec.font_family).toBe("monospace");
  expect(single!.spec.border_color!.focus).toEqual(toRgba(antdTheme().primary));

  cap.callbacks.get(single!.spec.on_change!)!("Ada");
  cap.callbacks.get(single!.spec.on_submit!)!("Ada");
  cap.callbacks.get(area!.spec.on_change!)!("hello");
  cap.callbacks.get(area!.spec.on_submit!)!("hello");
  expect(changes).toEqual(["input:Ada", "area:hello"]);
  expect(submits).toEqual(["input:Ada", "area:hello"]);

  dispose();
  inst.dispose();
});

test("Checkbox, Radio.Group, and Switch report toggles", () => {
  const [checked, setChecked] = createSignal(false);
  const [radio, setRadio] = createSignal("a");
  const [switched, setSwitched] = createSignal(false);
  const { cap, inst, dispose } = mountTree(() => (
    <Flex vertical>
      <Checkbox checked={checked()} onChange={setChecked}>
        Accept
      </Checkbox>
      <Radio.Group
        value={radio()}
        options={[
          { label: "A", value: "a" },
          { label: "B", value: "b" },
        ]}
        onChange={(value) => setRadio(String(value))}
      />
      <Switch checked={switched()} onChange={setSwitched} />
    </Flex>
  ));

  const pressNodes = () =>
    inserts(cap.ops)
      .filter((o) => o.node.type === "button")
      .map((o) => (o.node as { spec: ButtonSpec }).spec.on_press)
      .filter((id): id is number => typeof id === "number");

  const [checkbox, _radioA, radioB, toggle] = pressNodes();
  cap.callbacks.get(checkbox!)!();
  inst.flush();
  expect(checked()).toBe(true);
  cap.callbacks.get(radioB!)!();
  inst.flush();
  expect(radio()).toBe("b");
  cap.callbacks.get(toggle!)!();
  inst.flush();
  expect(switched()).toBe(true);

  dispose();
  inst.dispose();
});

test("Select opens its overlay, picks an option, and closes", () => {
  const [value, setValue] = createSignal<string | null>(null);
  const opened: boolean[] = [];
  const { cap, inst, dispose } = mountTree(() => (
    <Select
      value={value()}
      placeholder="pick one"
      options={[
        { label: "Alpha", value: "alpha" },
        { label: "Beta", value: "beta" },
      ]}
      onChange={(next) => setValue(String(next))}
      onOpenChange={(open) => opened.push(open)}
    />
  ));

  const allButtons = () =>
    inserts(cap.ops)
      .filter((o) => o.node.type === "button")
      .map((o) => o.node as { id: number; spec: ButtonSpec });
  const trigger = allButtons()[0]!;
  const options = allButtons().slice(1);
  expect(options).toHaveLength(2);

  const overlayInsert = inserts(cap.ops).find((o) => o.node.type === "overlay")!;
  const overlayId = overlayInsert.id;
  expect((overlayInsert.node as { spec: OverlaySpec }).spec.open).toBe(false);

  // Open
  let base = cap.ops.length;
  cap.callbacks.get(trigger.spec.on_press!)!();
  inst.flush();
  expect(opened).toEqual([true]);
  const openUpdate = updates(cap.ops.slice(base)).find((o) => o.id === overlayId)!;
  expect((specOf(openUpdate) as OverlaySpec).open).toBe(true);

  // Choose an option
  base = cap.ops.length;
  cap.callbacks.get(options[1]!.spec.on_press!)!();
  inst.flush();
  expect(value()).toBe("beta");
  expect(opened).toEqual([true, false]);
  const closeUpdate = updates(cap.ops.slice(base)).find((o) => o.id === overlayId)!;
  expect((specOf(closeUpdate) as OverlaySpec).open).toBe(false);

  dispose();
  inst.dispose();
});

test("Select renders trigger and option labels with their fontFamily", () => {
  const { cap, inst, dispose } = mountTree(() => (
    <Select
      value="consolas"
      options={[
        { label: "Consolas", value: "consolas", fontFamily: "Consolas" },
        { label: "Arial", value: "arial", fontFamily: "Arial" },
        { label: "Plain", value: "plain" },
      ]}
    />
  ));

  const texts = inserts(cap.ops)
    .filter((o) => o.node.type === "text")
    .map((o) => (o.node as { spec: TextSpec }).spec);
  const byContent = (content: string) => texts.filter((spec) => spec.content === content);

  expect(byContent("Consolas")).toHaveLength(2);
  expect(byContent("Consolas").every((spec) => spec.font_family === "Consolas")).toBe(true);
  expect(byContent("Arial")[0]!.font_family).toBe("Arial");
  expect(byContent("Plain")[0]!.font_family).toBeNull();

  dispose();
  inst.dispose();
});

test("Select renders all options without virtualization by default", () => {
  const options = Array.from({ length: 30 }, (_, index) => ({
    label: `Option ${index}`,
    value: `v${index}`,
  }));
  const { cap, inst, dispose } = mountTree(() => <Select placeholder="pick" options={options} />);

  const scroll = inserts(cap.ops)
    .filter((o) => o.node.type === "scroll")
    .map((o) => o.node as { id: number; type: "scroll"; spec: ScrollSpec })[0]!;
  expect(scroll.spec.on_scroll).toBeNull();
  const optionTexts = liveTexts(cap.ops).filter((text) => text.startsWith("Option "));
  expect(optionTexts).toHaveLength(30);
  expect(optionTexts).toContain("Option 0");
  expect(optionTexts).toContain("Option 29");

  dispose();
  inst.dispose();
});

test("Select virtualizes options when enabled and follows scroll offsets", () => {
  const options = Array.from({ length: 30 }, (_, index) => ({
    label: `Option ${index}`,
    value: `v${index}`,
  }));
  const { cap, inst, dispose } = mountTree(() => <Select placeholder="pick" options={options} virtual />);

  const scroll = inserts(cap.ops)
    .filter((o) => o.node.type === "scroll")
    .map((o) => o.node as { id: number; type: "scroll"; spec: ScrollSpec })[0]!;
  expect(scroll.spec.on_scroll).not.toBeNull();
  expect(liveTexts(cap.ops)).toContain("Option 0");
  expect(liveTexts(cap.ops)).toContain("Option 9");
  expect(liveTexts(cap.ops)).not.toContain("Option 10");
  expect(liveViewHeights(cap.ops)).toContain(716);

  cap.callbacks.get(scroll.spec.on_scroll!)!("", 0, 200);
  inst.flush();
  const texts = liveTexts(cap.ops);
  expect(texts).not.toContain("Option 0");
  expect(texts).toContain("Option 3");
  expect(texts).toContain("Option 15");
  expect(texts).not.toContain("Option 16");
  const heights = liveViewHeights(cap.ops);
  expect(heights).toContain(108);
  expect(heights).toContain(500);

  dispose();
  inst.dispose();
});

test("Typography forwards font props to text nodes", () => {
  const { cap, inst, dispose } = mountTree(() => (
    <Typography.Text
      fontSize={17}
      fontWeight={600}
      fontFamily="monospace"
      fontStyle="italic"
      letterSpacing={1.5}
      textDecoration="underline"
    >
      Styled
    </Typography.Text>
  ));

  const text = inserts(cap.ops)
    .filter((o) => o.node.type === "text")
    .map((o) => o.node as { type: "text"; spec: TextSpec })
    .find((n) => n.spec.content === "Styled")!;
  expect(text.spec).toMatchObject({
    font_size: 17,
    font_weight: 600,
    font_family: "monospace",
    font_style: 1,
    letter_spacing: 1.5,
    text_decoration: 1,
  });

  dispose();
  inst.dispose();
});

test("composite components render without errors", () => {
  const { cap, inst, dispose } = mountTree(() => (
    <Flex vertical gap="large" padding={16}>
      <Typography>
        <Typography.Title level={2}>Title</Typography.Title>
        <Typography.Paragraph>Paragraph</Typography.Paragraph>
        <Typography.Text strong>Strong</Typography.Text>
        <Typography.Link>Link</Typography.Link>
      </Typography>
      <Space size="middle">
        <Tag>Default</Tag>
        <Tag color="success" closable>
          Done
        </Tag>
      </Space>
      <Divider />
      <Card title="Card" extra="Extra">
        <Statistic title="Active" value={12345.6} precision={1} suffix="users" />
      </Card>
      <Alert type="success" message="Saved" description="All changes persisted." showIcon />
      <Progress percent={62} />
      <Tabs
        items={[
          { key: "one", label: "One", children: <Typography.Text>Panel one</Typography.Text> },
          { key: "two", label: "Two", children: <Typography.Text>Panel two</Typography.Text> },
        ]}
      />
      <Breadcrumb items={[{ title: "Home" }, { title: "Library" }, { title: "Data" }]} />
    </Flex>
  ));

  const textContents = inserts(cap.ops)
    .filter((o) => o.node.type === "text")
    .map((o) => (o.node as { spec: { content: string } }).spec.content);
  expect(textContents).toContain("Title");
  expect(textContents).toContain("Card");
  expect(textContents).toContain("12,345.6");
  expect(textContents).toContain("62%");
  expect(textContents).toContain("Panel one");
  expect(textContents).toContain("Library");
  expect(textContents).toContain("Done");

  dispose();
  inst.dispose();
});
