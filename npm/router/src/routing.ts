import {
  type Accessor,
  createComponent,
  createContext,
  createMemo,
  createRenderEffect,
  createSignal,
  type Owner,
  onCleanup,
  runWithOwner,
  type Element as SolidElement,
  untrack,
  useContext,
} from "solid-js";
import { createBeforeLeave } from "./lifecycle";
import type {
  BeforeLeaveEventArgs,
  Branch,
  Intent,
  Location,
  LocationChange,
  MatchFilterMap,
  MatchFilters,
  NavigateOptions,
  Navigator,
  Params,
  Path,
  PathMatch,
  RouteContext,
  RouteDefinition,
  RouteDescription,
  RouteMatch,
  RoutePreloadFunc,
  RouterContext,
  RouterIntegration,
  RouteSectionProps,
  SearchParams,
  SetSearchParams,
} from "./types";
import {
  createMatcher,
  createMemoObject,
  expandOptionals,
  extractSearchParams,
  invariant,
  joinPaths,
  mergeSearchString,
  parsePath,
  resolvePath,
  scoreRoute,
} from "./utils";

const MAX_REDIRECTS = 100;

export const RouterContextObj = createContext<RouterContext | null>(null);
export const RouteContextObj = createContext<RouteContext | null>(null);

export const useRouter = (): RouterContext =>
  invariant(useContext(RouterContextObj), "<A> and 'use' router primitives can be only used inside a Route.");

let TempRoute: RouteContext | undefined;

export const useRoute = (): RouteContext => TempRoute || useContext(RouteContextObj) || useRouter().base;

export const useResolvedPath = (path: () => string): Accessor<string | undefined> => {
  const route = useRoute();
  return createMemo(() => route.resolvePath(path()));
};

export const useHref = (to: () => string | undefined): Accessor<string | undefined> => {
  const router = useRouter();
  return createMemo(() => {
    const to_ = to();
    return to_ !== undefined ? router.renderPath(to_) : to_;
  });
};

export const useNavigate = (): Navigator => useRouter().navigatorFactory();

export const useLocation = <S = unknown>(): Location<S> => useRouter().location as Location<S>;

export const useIsRouting = (): (() => boolean) => useRouter().isRouting;

export type PreloadUrl = string | URL | (Path & { href?: string });

export const usePreloadRoute = (): ((url: PreloadUrl, options?: { preloadData?: boolean }) => void) => {
  const pre = useRouter().preloadRoute;
  return (url, options = {}) => {
    const parsed = preloadPath(url);
    pre(parsed, options.preloadData);
  };
};

function preloadPath(url: PreloadUrl): Path {
  if (typeof url === "string") return parsePath(url);
  if (typeof URL !== "undefined" && url instanceof URL) {
    return { pathname: url.pathname, search: url.search, hash: url.hash };
  }
  const candidate = url as Path & { href?: string };
  if (typeof candidate.href === "string" && candidate.pathname === undefined) {
    return parsePath(candidate.href);
  }
  const pathname = candidate.pathname || "/";
  const search = candidate.search || "";
  const hash = candidate.hash || "";
  return { pathname, search, hash };
}

export const useMatch = <S extends string>(
  path: () => S,
  matchFilters?: MatchFilters<S>,
): Accessor<PathMatch | undefined> => {
  const location = useLocation();
  const matchers = createMemo(() =>
    expandOptionals(path()).map((p) => createMatcher(p, undefined, matchFilters as MatchFilterMap | undefined)),
  );
  return createMemo(() => {
    for (const matcher of matchers()) {
      const match = matcher(location.pathname);
      if (match) return match;
    }
    return undefined;
  });
};

export const useCurrentMatches = (): (() => RouteMatch[]) => useRouter().matches;

export const useParams = <T extends Params>(): T => useRouter().params as T;

export const useSearchParams = <T extends SearchParams = SearchParams>(): [
  Partial<T>,
  (params: SetSearchParams, options?: Partial<NavigateOptions>) => void,
] => {
  const location = useLocation();
  const navigate = useNavigate();
  const setSearchParams = (params: SetSearchParams, options?: Partial<NavigateOptions>) => {
    const searchString = untrack(() => mergeSearchString(location.search, params) + location.hash);
    navigate(searchString, {
      scroll: false,
      resolve: false,
      ...options,
    });
  };
  return [location.query as Partial<T>, setSearchParams];
};

export const useBeforeLeave = (listener: (e: BeforeLeaveEventArgs) => void): void => {
  const unsubscribe = useRouter().beforeLeave.subscribe({
    listener,
    location: useLocation(),
    navigate: useNavigate(),
  });
  onCleanup(unsubscribe);
};

export function createRoutes(routeDef: RouteDefinition, base = ""): RouteDescription[] {
  const { component, preload, load, children, info, matchFilters } = routeDef;
  const isLeaf = !children || (Array.isArray(children) && !children.length);
  const shared = {
    key: routeDef as unknown,
    component: component as unknown as RouteDescription["component"],
    preload: (preload || load) as RoutePreloadFunc<unknown> | undefined,
    info: info as Record<string, unknown> | undefined,
  };
  const paths = routeDef.path === undefined ? [""] : Array.isArray(routeDef.path) ? routeDef.path : [routeDef.path];
  return paths.reduce<RouteDescription[]>((acc, originalPath) => {
    for (const expandedPath of expandOptionals(originalPath)) {
      const path = joinPaths(base, expandedPath);
      let pattern = isLeaf ? path : (path.split("/*", 1)[0] ?? "");
      pattern = pattern
        .split("/")
        .map((s) => {
          return s.startsWith(":") || s.startsWith("*") ? s : encodeURIComponent(s);
        })
        .join("/");
      acc.push({
        ...shared,
        originalPath,
        pattern,
        matcher: createMatcher(pattern, !isLeaf, matchFilters as MatchFilterMap | undefined),
      });
    }
    return acc;
  }, []);
}

export function createBranch(routes: RouteDescription[], index = 0): Branch {
  return {
    routes,
    score: scoreRoute(routes[routes.length - 1]!) * 10000 - index,
    matcher(location) {
      const matches: RouteMatch[] = [];
      for (let i = routes.length - 1; i >= 0; i--) {
        const route = routes[i]!;
        const match = route.matcher(location);
        if (!match) {
          return null;
        }
        matches.unshift({
          ...match,
          route,
        });
      }
      return matches;
    },
  };
}

function asArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

export function createBranches(
  routeDef: RouteDefinition | RouteDefinition[],
  base = "",
  stack: RouteDescription[] = [],
  branches: Branch[] = [],
): Branch[] {
  const routeDefs = asArray(routeDef);
  for (let i = 0, len = routeDefs.length; i < len; i++) {
    const def = routeDefs[i];
    if (def && typeof def === "object") {
      const routes = createRoutes(def, base);
      for (const route of routes) {
        stack.push(route);
        const defChildren = def.children;
        const isEmptyArray = Array.isArray(defChildren) && defChildren.length === 0;
        if (defChildren && !isEmptyArray) {
          createBranches(defChildren, route.pattern, stack, branches);
        } else {
          const branch = createBranch([...stack], branches.length);
          branches.push(branch);
        }
        stack.pop();
      }
    }
  }
  return stack.length ? branches : branches.sort((a, b) => b.score - a.score);
}

export function getRouteMatches(branches: Branch[], location: string): RouteMatch[] {
  for (let i = 0, len = branches.length; i < len; i++) {
    const match = branches[i]!.matcher(location);
    if (match) {
      return match;
    }
  }
  return [];
}

function createLocation(
  path: () => string,
  state: () => unknown,
  queryWrapper?: (getQuery: () => SearchParams) => SearchParams,
): Location {
  const fallback = { pathname: "/", search: "", hash: "", raw: "/" };
  const parsed = createMemo(
    (prev?: ReturnType<typeof parsePath>) => {
      const path_ = path();
      try {
        return parsePath(path_);
      } catch (err) {
        console.error(`Invalid path ${path_}`, err);
        return prev ?? fallback;
      }
    },
    {
      equals: (a, b) => a.pathname === b.pathname && a.search === b.search && a.hash === b.hash,
    },
  );
  const pathname = createMemo(() => parsed().pathname);
  const search = createMemo(() => parsed().search);
  const hash = createMemo(() => parsed().hash);
  const key = () => "";
  const queryFn = () => extractSearchParams(parsed().search);
  return {
    get pathname() {
      return pathname();
    },
    get search() {
      return search();
    },
    get hash() {
      return hash();
    },
    get state() {
      return state() as Location["state"];
    },
    get key() {
      return key();
    },
    query: queryWrapper ? queryWrapper(queryFn) : createMemoObject(queryFn),
  };
}

let intent: Intent | undefined;
export function getIntent(): Intent | undefined {
  return intent;
}
let inPreloadFn = false;
export function getInPreloadFn(): boolean {
  return inPreloadFn;
}
export function setInPreloadFn(value: boolean): void {
  inPreloadFn = value;
}

export interface RouterContextOptions {
  base?: string;
  singleFlight?: boolean;
  transformUrl?: (url: string) => string;
}

export function createRouterContext(
  integration: RouterIntegration,
  branches: () => Branch[],
  getContext?: () => Owner | null,
  options: RouterContextOptions = {},
): RouterContext {
  intent = undefined;
  const {
    signal: [source, setSource],
    utils = {},
  } = integration;
  const parsePathFn = utils.parsePath || ((p: string) => p);
  const renderPath = utils.renderPath || ((p: string) => p);
  const beforeLeave = utils.beforeLeave || createBeforeLeave();
  const basePath = resolvePath("", options.base || "");
  if (basePath === undefined) {
    throw new Error(`${basePath} is not a valid base path`);
  }
  const initialSource = untrack(() => source());
  const startsAtBase = Boolean(basePath) && !initialSource.value;
  const initialLocation: LocationChange = startsAtBase ? { ...initialSource, value: basePath } : initialSource;
  if (startsAtBase) {
    setSource({ value: basePath, replace: true, scroll: false });
  }
  const isRouting = createSignal(false)[0];
  let latestTarget: LocationChange = {
    value: initialLocation.value,
    state: initialLocation.state,
  };

  const transition = (newIntent: Intent, newTarget: LocationChange) => {
    if (newTarget.value === latestTarget.value && newTarget.state === latestTarget.state) return;
    intent = newIntent;
    latestTarget = { ...latestTarget, value: newTarget.value, state: newTarget.state };
    setReference(newTarget.value);
    setState(newTarget.state);
    if (newIntent === "navigate") navigateEnd(newTarget);
  };

  const [reference, setReference] = createSignal(initialLocation.value);
  const [state, setState] = createSignal<unknown>(initialLocation.state);
  const location = createLocation(reference, state, utils.queryWrapper);
  const referrers: LocationChange[] = [];

  const matches = createMemo(() => {
    if (typeof options.transformUrl === "function") {
      return getRouteMatches(branches(), options.transformUrl(location.pathname));
    }
    return getRouteMatches(branches(), location.pathname);
  });

  const buildParams = (): Params => {
    const m = matches();
    const params: Params = {};
    for (let i = 0; i < m.length; i++) {
      Object.assign(params, m[i]!.params);
    }
    return params;
  };

  const params = utils.paramsWrapper ? utils.paramsWrapper(buildParams, branches) : createMemoObject(buildParams);

  const baseRoute: RouteContext = {
    pattern: basePath,
    path: () => basePath,
    outlet: () => null,
    resolvePath(to) {
      return resolvePath(basePath, to);
    },
  };

  createRenderEffect(
    () => source(),
    (src) => {
      transition("native", src);
    },
    { defer: true },
  );

  return {
    base: baseRoute,
    location,
    params,
    isRouting,
    renderPath,
    parsePath: parsePathFn,
    navigatorFactory,
    matches,
    beforeLeave,
    preloadRoute,
    singleFlight: options.singleFlight === undefined ? true : options.singleFlight,
  };

  function navigateFromRoute(route: RouteContext, to: string | number, options?: Partial<NavigateOptions>): void {
    // Untrack when navigating from an effect so route reads do not become dependencies.
    untrack(() => {
      if (typeof to === "number") {
        if (!to) {
          // A delta of 0 stays at the current location.
        } else if (utils.go) {
          utils.go(to);
        } else {
          console.warn("Router integration does not support relative routing");
        }
        return;
      }
      const queryOnly = !to || to[0] === "?";
      const {
        replace,
        resolve,
        scroll,
        state: nextState,
      } = {
        replace: false,
        resolve: !queryOnly,
        scroll: true,
        ...options,
      };
      const resolvedTo = resolve ? route.resolvePath(to) : resolvePath((queryOnly && location.pathname) || "", to);
      if (resolvedTo === undefined) {
        throw new Error(`Path '${to}' is not a routable path`);
      } else if (referrers.length >= MAX_REDIRECTS) {
        throw new Error("Too many redirects");
      }
      const current = latestTarget.value;
      if (resolvedTo !== current || nextState !== latestTarget.state) {
        if (beforeLeave.confirm(resolvedTo, options)) {
          referrers.push({ value: current, replace, scroll, state: latestTarget.state });
          transition("navigate", {
            value: resolvedTo,
            state: nextState,
          });
        }
      }
    });
  }

  function navigatorFactory(route?: RouteContext): Navigator {
    route = route || useContext(RouteContextObj) || baseRoute;
    return (to: string | number, options?: Partial<NavigateOptions>) => navigateFromRoute(route, to, options);
  }

  function navigateEnd(next: LocationChange): void {
    const first = referrers[0];
    if (first) {
      setSource({
        ...next,
        replace: first.replace,
        scroll: first.scroll,
      });
      referrers.length = 0;
    }
  }

  function preloadRoute(url: Path, preloadData?: boolean): void {
    const routeMatches = getRouteMatches(branches(), url.pathname);
    const prevIntent = intent;
    intent = "preload";
    try {
      for (const match of routeMatches) {
        const { route, params: routeParams } = match;
        if (route.component?.preload) route.component.preload();
        const { preload } = route;
        inPreloadFn = true;
        try {
          if (preloadData && preload) {
            runWithOwner(getContext?.() ?? null, () =>
              preload({
                params: routeParams,
                location: {
                  pathname: url.pathname,
                  search: url.search,
                  hash: url.hash,
                  query: extractSearchParams(url.search),
                  state: null,
                  key: "",
                },
                intent: "preload",
              }),
            );
          }
        } finally {
          inPreloadFn = false;
        }
      }
    } finally {
      intent = prevIntent;
    }
  }
}

export function createRouteContext(
  router: RouterContext,
  parent: RouteContext,
  outlet: () => SolidElement,
  match: () => RouteMatch,
): RouteContext {
  const { base, location, params } = router;
  const { pattern, component, preload } = match().route;
  const path = createMemo(() => match().path);
  if (component?.preload) component.preload();
  inPreloadFn = true;
  const data = preload ? preload({ params, location, intent: intent || "initial" }) : undefined;
  inPreloadFn = false;
  const route: RouteContext = {
    parent,
    pattern,
    path,
    outlet: () =>
      component
        ? createComponent(component, {
            params,
            location,
            data,
            get children() {
              return outlet();
            },
          } as RouteSectionProps)
        : outlet(),
    resolvePath(to) {
      return resolvePath(base.path(), to, path());
    },
  };
  return route;
}
