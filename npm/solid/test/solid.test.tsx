import { expect, test } from "bun:test";
import type { ButtonSpec, InputSpec, ScrollSpec, TextSpec, TreeOp } from "@dui4/core/protocol";
import { setTheme } from "@dui4/core/theme";
import { createRoot, createSignal, For, Show, type Element as SolidElement } from "solid-js";
import { createSolidRenderer, type RendererSink, type SolidNode, type SolidRenderer } from "../src/renderer";

function makeSink() {
  const ops: TreeOp[] = [];
  const callbacks = new Map<number, (text: string, x?: number, y?: number) => void>();
  const released: number[] = [];
  const sink: RendererSink = {
    registerCallback(nodeId, slot, handler) {
      const cid = (nodeId * 4 + slot) >>> 0;
      if (handler) callbacks.set(cid, handler);
      else callbacks.delete(cid);
      return handler ? cid : null;
    },
    releaseCallbacks(nodeId) {
      released.push(nodeId);
      for (let slot = 0; slot < 4; slot++) callbacks.delete((nodeId * 4 + slot) >>> 0);
    },
    patch(batch) {
      ops.push(...batch);
    },
  };
  return { ops, callbacks, released, sink };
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

test("首次挂载按先父后子输出 insert，按钮回调可触发", () => {
  setTheme("dark");
  let pressed = 0;
  const { cap, inst, dispose } = mountTree(() => (
    <view direction="column" gap={12}>
      <text>hello</text>
      <button onPress={() => pressed++}>点我</button>
    </view>
  ));

  expect(cap.ops.map((o) => o.type)).toEqual(["insert", "insert", "insert", "insert"]);
  const inserts = cap.ops as Extract<TreeOp, { type: "insert" }>[];
  const view = inserts[0]!;
  expect(view.parent).toBeNull();
  expect(view.index).toBe(0);
  expect(view.node).toMatchObject({ type: "view", spec: { direction: 2, gap: 12 } });

  const text = inserts[1]!;
  expect(text.parent).toBe(view.id);
  expect(text.node).toMatchObject({ type: "text", spec: { content: "hello" } });

  const button = inserts[2]!;
  expect(button.parent).toBe(view.id);
  const spec = (button.node as { type: "button"; spec: ButtonSpec }).spec;
  const label = inserts[3]!;
  expect(label.parent).toBe(button.id);
  expect(label.node).toMatchObject({ type: "text", spec: { content: "点我" } });
  expect(label.node).toMatchObject({
    type: "text",
    spec: { font_size: spec.font_size, color: spec.color },
  });

  expect(typeof spec.on_press).toBe("number");
  cap.callbacks.get(spec.on_press!)!();
  expect(pressed).toBe(1);

  dispose();
  inst.dispose();
});

test("文本默认换行，按钮内文本默认不换行且可显式覆盖", () => {
  setTheme("dark");
  const { cap, inst, dispose } = mountTree(() => (
    <view direction="column">
      <text>auto wrap</text>
      <text wrap={false}>no wrap</text>
      <button>button label</button>
      <button>
        <text>button text node</text>
      </button>
      <button>
        <text wrap={true}>button wrap override</text>
      </button>
    </view>
  ));

  const textSpecs = cap.ops
    .filter((o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "text")
    .map((o) => (o.node as { type: "text"; spec: TextSpec }).spec);
  const byContent = new Map(textSpecs.map((s) => [s.content, s]));
  expect(byContent.get("auto wrap")?.wrap).toBe(true);
  expect(byContent.get("no wrap")?.wrap).toBe(false);
  expect(byContent.get("button label")?.wrap).toBe(false);
  expect(byContent.get("button text node")?.wrap).toBe(false);
  expect(byContent.get("button wrap override")?.wrap).toBe(true);

  dispose();
  inst.dispose();
});

test("文本元素的文本子节点合并为 content，更新只发 update", () => {
  setTheme("dark");
  const [count, setCount] = createSignal(2);
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <text>共 {count()} 次</text>
    </view>
  ));

  expect(cap.ops.map((o) => o.type)).toEqual(["insert", "insert"]);
  const textOp = cap.ops[1] as Extract<TreeOp, { type: "insert" }>;
  expect(textOp.node).toMatchObject({ type: "text", spec: { content: "共 2 次" } });

  const base = cap.ops.length;
  setCount(5);
  inst.flush();
  const updates = cap.ops.slice(base);
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    type: "update",
    id: textOp.id,
    node: { type: "text", spec: { content: "共 5 次" } },
  });

  dispose();
  inst.dispose();
});

test("input 回调触发信号更新并回写 value", () => {
  setTheme("dark");
  const [name, setName] = createSignal("dui4");
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <input value={name()} onChange={(text) => setName(text)} />
    </view>
  ));

  const inputOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "input",
  )!;
  const spec = (inputOp.node as { type: "input"; spec: InputSpec }).spec;
  expect(spec.value).toBe("dui4");
  expect(typeof spec.on_change).toBe("number");

  const base = cap.ops.length;
  cap.callbacks.get(spec.on_change!)!("hello");
  inst.flush();
  expect(name()).toBe("hello");
  const update = cap.ops
    .slice(base)
    .find((o): o is Extract<TreeOp, { type: "update" }> => o.type === "update" && o.id === inputOp.id);
  expect(update?.node).toMatchObject({ type: "input", spec: { value: "hello" } });

  dispose();
  inst.dispose();
});

test("image 节点支持 src/width/fit 并随属性更新", () => {
  setTheme("dark");
  const [src, setSrc] = createSignal("a.png");
  const [fit, setFit] = createSignal<"contain" | "cover" | "fill">("cover");
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <image src={src()} width={64} fit={fit()} />
      <image src="b.png" height={32} />
    </view>
  ));

  const imageOps = cap.ops.filter(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "image",
  );
  expect(imageOps).toHaveLength(2);
  expect(imageOps[0]!.node).toEqual({
    type: "image",
    spec: { src: "a.png", width: { t: 1, v: 64 }, height: { t: 0 }, fit: 1, tint: null },
  });
  expect(imageOps[1]!.node).toEqual({
    type: "image",
    spec: { src: "b.png", width: { t: 0 }, height: { t: 1, v: 32 }, fit: 0, tint: null },
  });

  const base = cap.ops.length;
  setSrc("c.png");
  setFit("fill");
  inst.flush();
  const updates = cap.ops.slice(base);
  expect(updates).toHaveLength(1);
  expect(updates[0]).toEqual({
    type: "update",
    id: imageOps[0]!.id,
    node: {
      type: "image",
      spec: { src: "c.png", width: { t: 1, v: 64 }, height: { t: 0 }, fit: 2, tint: null },
    },
  });

  dispose();
  inst.dispose();
});

test("scroll 回调注册并传递滚动偏移", () => {
  setTheme("dark");
  const offsets: [number, number][] = [];
  const { cap, inst, dispose } = mountTree(() => (
    <scroll width={100} height={80} onScroll={(x, y) => offsets.push([x, y])}>
      <text>row</text>
    </scroll>
  ));

  const scrollOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "scroll",
  )!;
  const spec = (scrollOp.node as { type: "scroll"; spec: ScrollSpec }).spec;
  expect(typeof spec.on_scroll).toBe("number");
  cap.callbacks.get(spec.on_scroll!)!("", 0, 48);
  expect(offsets).toEqual([[0, 48]]);

  dispose();
  inst.dispose();
});

test("For 重排发 move，Show 切换发 insert/remove", () => {
  setTheme("dark");
  const [items, setItems] = createSignal([1, 2, 3]);
  const [visible, setVisible] = createSignal(false);
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <For each={items()}>{(x) => <text>{x}</text>}</For>
      <Show when={visible()}>
        <text>extra</text>
      </Show>
    </view>
  ));

  expect(cap.ops.map((o) => o.type)).toEqual(["insert", "insert", "insert", "insert"]);

  let base = cap.ops.length;
  setVisible(true);
  inst.flush();
  expect(
    cap.ops
      .slice(base)
      .some(
        (o) =>
          o.type === "insert" &&
          o.node.type === "text" &&
          (o.node as { type: "text"; spec: { content: string } }).spec.content === "extra",
      ),
  ).toBe(true);

  base = cap.ops.length;
  setItems([3, 1, 2]);
  inst.flush();
  expect(cap.ops.slice(base).some((o) => o.type === "move")).toBe(true);

  base = cap.ops.length;
  setItems([1, 2]);
  inst.flush();
  expect(cap.ops.slice(base).some((o) => o.type === "remove")).toBe(true);

  base = cap.ops.length;
  setVisible(false);
  inst.flush();
  expect(cap.ops.slice(base).some((o) => o.type === "remove")).toBe(true);

  dispose();
  inst.dispose();
});

test("Show 的哨兵节点不参与 Rust 子节点索引", () => {
  setTheme("dark");
  const [items, setItems] = createSignal(["b", "c"]);
  const [visible, setVisible] = createSignal(false);
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <Show when={visible()}>
        <text>top</text>
      </Show>
      <For each={items()}>{(x) => <text>{x}</text>}</For>
    </view>
  ));

  const viewId = (cap.ops[0] as Extract<TreeOp, { type: "insert" }>).id;
  const base = cap.ops.length;
  setItems(["a", "b", "c"]);
  inst.flush();
  const inserted = cap.ops
    .slice(base)
    .find(
      (o): o is Extract<TreeOp, { type: "insert" }> =>
        o.type === "insert" &&
        o.node.type === "text" &&
        (o.node as { type: "text"; spec: { content: string } }).spec.content === "a",
    )!;
  expect(inserted.parent).toBe(viewId);
  expect(inserted.index).toBe(0);

  dispose();
  inst.dispose();
});

test("主题切换让默认颜色节点发出 update", () => {
  setTheme("dark");
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <text>主题</text>
      <button>按钮</button>
    </view>
  ));

  const textOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "text" && o.parent !== null,
  )!;
  const buttonOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "button",
  )!;
  const labelOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> =>
      o.type === "insert" && o.node.type === "text" && o.parent === buttonOp.id,
  )!;

  const base = cap.ops.length;
  setTheme("light");
  inst.markAllDirty();
  inst.flush();
  const updates = cap.ops.slice(base).filter((o) => o.type === "update");
  const updatedIds = new Set(updates.map((o) => o.id));
  expect(updatedIds.has(textOp.id)).toBe(true);
  expect(updatedIds.has(buttonOp.id)).toBe(true);
  expect(updatedIds.has(labelOp.id)).toBe(true);

  dispose();
  inst.dispose();
});

test("字体 props 映射到 spec，按钮裸文本只继承 fontSize 与 color", () => {
  setTheme("dark");
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <text
        fontSize={18}
        fontWeight={600}
        fontFamily="  serif  "
        fontStyle="italic"
        letterSpacing={1.5}
        textDecoration="underline"
      >
        styled
      </text>
      <button fontSize={20}>plain</button>
      <input
        value="v"
        fontSize={17}
        fontWeight={700}
        fontFamily="monospace"
        fontStyle="oblique"
        letterSpacing={0.5}
        textDecoration="overline"
      />
    </view>
  ));

  const textSpec = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> =>
      o.type === "insert" && o.node.type === "text" && o.node.spec.content === "styled",
  )!.node.spec as TextSpec;
  expect(textSpec).toEqual({
    content: "styled",
    font_size: 18,
    color: { r: 235 / 255, g: 236 / 255, b: 244 / 255, a: 1 },
    wrap: true,
    font_weight: 600,
    line_height: 0,
    font_family: "serif",
    font_style: 1,
    letter_spacing: 1.5,
    text_decoration: 1,
  });

  const buttonOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "button",
  )!;
  const labelSpec = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> =>
      o.type === "insert" && o.node.type === "text" && o.parent === buttonOp.id,
  )!.node.spec as TextSpec;
  expect(labelSpec.font_size).toBe(20);
  expect(labelSpec.color).toEqual((buttonOp.node.spec as ButtonSpec).color);
  expect(labelSpec.font_weight).toBe(400);
  expect(labelSpec.font_family).toBeNull();
  expect(labelSpec.font_style).toBe(0);
  expect(labelSpec.letter_spacing).toBe(0);
  expect(labelSpec.text_decoration).toBe(0);

  const inputOp = cap.ops.find(
    (o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert" && o.node.type === "input",
  )!;
  expect(inputOp.node.spec).toMatchObject({
    value: "v",
    font_size: 17,
    font_weight: 700,
    font_family: "monospace",
    font_style: 2,
    letter_spacing: 0.5,
    text_decoration: 3,
  });

  dispose();
  inst.dispose();
});

test("ref 写入节点 id，overlay anchor 解析到对应节点", () => {
  setTheme("dark");
  let anchor: SolidNode | undefined;
  let callbackId = 0;
  const { cap, inst, dispose } = mountTree(() => (
    <view>
      <view ref={anchor}>
        <text>锚点</text>
      </view>
      <view ref={(node) => (callbackId = node.id)} />
      <overlay open anchor={() => anchor}>
        <text>菜单</text>
      </overlay>
    </view>
  ));

  const inserts = cap.ops.filter((o): o is Extract<TreeOp, { type: "insert" }> => o.type === "insert");
  const childrenOfRoot = inserts.filter((o) => o.parent === inserts[0]!.id);
  const anchorView = childrenOfRoot[0]!;
  expect(anchor?.id).toBe(anchorView.id);
  expect(callbackId).toBe(childrenOfRoot[1]!.id);

  const overlayOp = childrenOfRoot.find((o) => o.node.type === "overlay")!;
  expect(overlayOp.node).toMatchObject({ type: "overlay", spec: { open: true, anchor: anchorView.id } });

  dispose();
  inst.dispose();
});
