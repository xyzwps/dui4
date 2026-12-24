import { beforeEach, expect, test } from "bun:test";
import type { NodeKind, TreeOp } from "@dui4/core/protocol";
import { setTheme } from "@dui4/solid";
import { createSolidRenderer, type RendererSink, type SolidNode, type SolidRenderer } from "@dui4/solid/renderer";
import { createRoot, createSignal, type Element as SolidElement } from "solid-js";
import {
  createMemoryHistory,
  type Location,
  MemoryRouter,
  Navigate,
  type Navigator,
  Route,
  type RoutePreloadFuncArgs,
  type RouteSectionProps,
  useBeforeLeave,
  useCurrentMatches,
  useHref,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
  usePreloadRoute,
  useResolvedPath,
  useSearchParams,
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

beforeEach(() => {
  setTheme("dark");
});

test("MemoryRouter renders the initial route and updates after navigate", () => {
  let navigate!: Navigator;
  let location!: Location;
  const intents: string[] = [];

  function Home() {
    return <text>home</text>;
  }

  function User(props: RouteSectionProps<string>) {
    const params = useParams();
    return (
      <view>
        <text>user:{params.id}</text>
        <text>data:{props.data}</text>
      </view>
    );
  }

  const userPreload = (args: RoutePreloadFuncArgs) => {
    intents.push(args.intent);
    return `loaded-${args.params.id}`;
  };

  function Layout(props: RouteSectionProps<{ title: string }>) {
    navigate = useNavigate();
    location = useLocation();
    return (
      <view>
        <text>title:{props.data.title}</text>
        <text>path:{location.pathname}</text>
        {props.children}
      </view>
    );
  }

  const rootPreload = () => ({ title: "root" });

  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter root={Layout} rootPreload={rootPreload}>
      <Route path="/" component={Home} />
      <Route path="/users/:id" preload={userPreload} component={User} />
    </MemoryRouter>
  ));

  expect(liveTexts(cap.ops)).toEqual(["title:root", "path:/", "home"]);
  expect(location.pathname).toBe("/");

  navigate("/users/42");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["title:root", "path:/users/42", "user:42", "data:loaded-42"]);
  expect(location.pathname).toBe("/users/42");
  expect(intents).toEqual(["navigate"]);

  dispose();
  inst.dispose();
});

test("location exposes search, hash, query and state; useSearchParams updates the query", () => {
  let navigate!: Navigator;
  let location!: Location;
  let searchParams!: ReturnType<typeof useSearchParams>[0];
  let setSearchParams!: ReturnType<typeof useSearchParams>[1];

  function Page() {
    navigate = useNavigate();
    location = useLocation();
    [searchParams, setSearchParams] = useSearchParams();
    return <text>page</text>;
  }

  const history = createMemoryHistory();
  history.set({ value: "/page?tab=info&keep=1&dup=a&dup=b#section", replace: true });

  const { inst, dispose } = mountTree(() => (
    <MemoryRouter history={history}>
      <Route path="/page" component={Page} />
    </MemoryRouter>
  ));

  expect(location.pathname).toBe("/page");
  expect(location.search).toBe("?tab=info&keep=1&dup=a&dup=b");
  expect(location.hash).toBe("#section");
  expect(location.query.tab).toBe("info");
  expect(location.query.dup).toEqual(["a", "b"]);
  expect(searchParams.tab).toBe("info");

  setSearchParams({ tab: "posts", tag: ["x", "y"], keep: "" });
  inst.flush();
  expect(location.pathname).toBe("/page");
  expect(location.search).toBe("?tab=posts&dup=a&dup=b&tag=x&tag=y");
  expect(location.hash).toBe("#section");
  expect(location.query.tab).toBe("posts");
  expect(location.query.tag).toEqual(["x", "y"]);
  expect(location.query.keep).toBeUndefined();

  navigate("/page?tab=overview", { state: { from: "test" } });
  inst.flush();
  expect(location.search).toBe("?tab=overview");
  expect(location.hash).toBe("");
  expect(location.state).toEqual({ from: "test" });

  dispose();
  inst.dispose();
});

test("nested routes render through outlets and route hooks read match data", () => {
  let navigate!: Navigator;
  let location!: Location;
  let resolved!: () => string | undefined;
  let href!: () => string | undefined;
  let match!: () => { params: Record<string, string | undefined> } | undefined;
  let currentMatches!: () => { route: { pattern: string } }[];
  let search!: ReturnType<typeof useSearchParams>[1];

  function UsersLayout(props: RouteSectionProps) {
    navigate = useNavigate();
    location = useLocation();
    resolved = useResolvedPath(() => "42");
    href = useHref(() => "/users/42");
    currentMatches = useCurrentMatches();
    const params = useParams();
    return (
      <view>
        <text>layout:{params.id ?? "list"}</text>
        {props.children}
      </view>
    );
  }

  function UsersIndex() {
    return <text>index</text>;
  }

  function UserDetail() {
    const params = useParams();
    match = useMatch(() => "/users/:id");
    [, search] = useSearchParams();
    return <text>detail:{params.id}</text>;
  }

  const history = createMemoryHistory();
  history.set({ value: "/users", replace: true });
  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter history={history}>
      <Route path="/users" component={UsersLayout}>
        <Route path="/" component={UsersIndex} />
        <Route path="/:id" component={UserDetail} />
      </Route>
      <Route path="/404" component={() => <text>not-found</text>} />
    </MemoryRouter>
  ));

  expect(liveTexts(cap.ops)).toEqual(["layout:list", "index"]);

  navigate("/users/7");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["layout:7", "detail:7"]);
  expect(location.pathname).toBe("/users/7");
  expect(resolved()).toBe("/users/42");
  expect(href()).toBe("/users/42");
  expect(match()?.params.id).toBe("7");
  expect(currentMatches().map((m) => m.route.pattern)).toEqual(["/users", "/users/:id"]);

  search({ tab: "profile" });
  inst.flush();
  expect(location.search).toBe("?tab=profile");
  expect(liveTexts(cap.ops)).toEqual(["layout:7", "detail:7"]);

  dispose();
  inst.dispose();
});

test("history back, forward and go navigate the memory history", () => {
  let navigate!: Navigator;
  let location!: Location;

  function Page(props: { name: string }) {
    return <text>page:{props.name}</text>;
  }

  function Shell(props: RouteSectionProps) {
    navigate = useNavigate();
    location = useLocation();
    return <view>{props.children}</view>;
  }

  const history = createMemoryHistory();
  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter history={history} root={Shell}>
      <Route path="/a" component={() => <Page name="a" />} />
      <Route path="/b" component={() => <Page name="b" />} />
      <Route path="/c" component={() => <Page name="c" />} />
    </MemoryRouter>
  ));

  expect(location.pathname).toBe("/");

  navigate("/a");
  inst.flush();
  navigate("/b");
  inst.flush();
  navigate("/c");
  inst.flush();
  expect(location.pathname).toBe("/c");
  expect(liveTexts(cap.ops)).toEqual(["page:c"]);

  history.back();
  inst.flush();
  expect(location.pathname).toBe("/b");
  expect(liveTexts(cap.ops)).toEqual(["page:b"]);

  history.forward();
  inst.flush();
  expect(location.pathname).toBe("/c");
  expect(liveTexts(cap.ops)).toEqual(["page:c"]);

  navigate(-3);
  inst.flush();
  expect(location.pathname).toBe("/");
  expect(liveTexts(cap.ops)).toEqual([]);

  dispose();
  inst.dispose();
});

test("useBeforeLeave can block navigation and retry with force", () => {
  let navigate!: Navigator;
  let location!: Location;
  let retry: (() => void) | undefined;
  const seen: { from: string; to: string | number }[] = [];

  function Home() {
    navigate = useNavigate();
    location = useLocation();
    useBeforeLeave((e) => {
      seen.push({ from: e.from.pathname, to: e.to });
      e.preventDefault();
      retry = () => e.retry(true);
    });
    return <text>home</text>;
  }

  function Next() {
    return <text>next</text>;
  }

  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter>
      <Route path="/" component={Home} />
      <Route path="/next" component={Next} />
    </MemoryRouter>
  ));

  expect(liveTexts(cap.ops)).toEqual(["home"]);
  navigate("/next");
  inst.flush();
  expect(location.pathname).toBe("/");
  expect(liveTexts(cap.ops)).toEqual(["home"]);
  expect(seen).toEqual([{ from: "/", to: "/next" }]);

  retry!();
  inst.flush();
  expect(location.pathname).toBe("/next");
  expect(liveTexts(cap.ops)).toEqual(["next"]);

  dispose();
  inst.dispose();
});

test("Navigate redirects with replace and forwards state", () => {
  let location!: Location;

  function Target() {
    location = useLocation();
    return <text>target</text>;
  }

  function Redirect() {
    return <Navigate href="/target" state={{ reason: "redirect" }} />;
  }

  const history = createMemoryHistory();
  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter history={history}>
      <Route path="/" component={Redirect} />
      <Route path="/target" component={Target} />
    </MemoryRouter>
  ));

  expect(liveTexts(cap.ops)).toEqual(["target"]);
  expect(location.pathname).toBe("/target");
  expect(location.state).toEqual({ reason: "redirect" });
  expect(history.get()).toBe("/target");

  dispose();
  inst.dispose();
});

test("matches optional params, splats and falls through when nothing matches", () => {
  let navigate!: Navigator;
  let location!: Location;
  let paramsProxy!: ReturnType<typeof useParams>;

  function Shell(props: RouteSectionProps) {
    navigate = useNavigate();
    location = useLocation();
    return <view>{props.children}</view>;
  }

  function Optional() {
    const p = useParams();
    paramsProxy = p;
    return <text>optional:{p.id ?? "none"}</text>;
  }

  function Files() {
    const p = useParams();
    paramsProxy = p;
    return <text>files:{p.path}</text>;
  }

  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter root={Shell}>
      <Route path="/optional/:id?" component={Optional} />
      <Route path="/files/*path" component={Files} />
    </MemoryRouter>
  ));

  expect(location.pathname).toBe("/");
  expect(liveTexts(cap.ops)).toEqual([]);

  navigate("/optional");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["optional:none"]);
  expect(paramsProxy.id).toBeUndefined();

  navigate("/optional/abc");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["optional:abc"]);
  expect(paramsProxy.id).toBe("abc");

  navigate("/files/a/b/c.txt");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["files:a/b/c.txt"]);
  expect(paramsProxy.path).toBe("a/b/c.txt");

  navigate("/missing");
  inst.flush();
  expect(location.pathname).toBe("/missing");
  expect(liveTexts(cap.ops)).toEqual([]);

  dispose();
  inst.dispose();
});

test("preload runs with initial, navigate and manual preload intents", () => {
  let navigate!: Navigator;
  let preloadRoute!: ReturnType<typeof usePreloadRoute>;
  const intents: { intent: string; pathname: string; id?: string }[] = [];

  function Capture(props: RouteSectionProps) {
    navigate = useNavigate();
    preloadRoute = usePreloadRoute();
    return <view>{props.children}</view>;
  }

  function Page(props: RouteSectionProps<string>) {
    return <text>page:{props.data}</text>;
  }

  const preload = (args: RoutePreloadFuncArgs) => {
    intents.push({ intent: args.intent, pathname: args.location.pathname, id: args.params.id });
    return `data-${args.params.id ?? "root"}`;
  };

  const rootPreload = (args: RoutePreloadFuncArgs) => {
    intents.push({ intent: args.intent, pathname: args.location.pathname });
    return undefined;
  };

  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter root={Capture} rootPreload={rootPreload}>
      <Route path="/" component={() => <text>root</text>} />
      <Route path="/items/:id" preload={preload} component={Page} />
    </MemoryRouter>
  ));

  expect(intents).toEqual([{ intent: "initial", pathname: "/", id: undefined }]);
  navigate("/items/5");
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["page:data-5"]);
  expect(intents[intents.length - 1]).toEqual({ intent: "navigate", pathname: "/items/5", id: "5" });

  preloadRoute("/items/9", { preloadData: true });
  expect(intents[intents.length - 1]).toEqual({ intent: "preload", pathname: "/items/9", id: "9" });

  dispose();
  inst.dispose();
});

test("signal updates still drive router state", () => {
  let navigate!: Navigator;
  const [count, setCount] = createSignal(0);

  function Page() {
    navigate = useNavigate();
    return <text>count:{count()}</text>;
  }

  const { cap, inst, dispose } = mountTree(() => (
    <MemoryRouter>
      <Route path="/" component={Page} />
    </MemoryRouter>
  ));

  expect(liveTexts(cap.ops)).toEqual(["count:0"]);
  navigate("/?x=1");
  inst.flush();
  setCount(2);
  inst.flush();
  expect(liveTexts(cap.ops)).toEqual(["count:2"]);

  dispose();
  inst.dispose();
});
