import {
  type Component,
  children,
  createMemo,
  createRenderEffect,
  createRoot,
  getOwner,
  merge,
  type Owner,
  Show,
  type Element as SolidElement,
  untrack,
} from "solid-js";
import {
  createBranches,
  createRouteContext,
  createRouterContext,
  getIntent,
  RouteContextObj,
  RouterContextObj,
  setInPreloadFn,
  useLocation,
  useNavigate,
} from "./routing";
import type {
  Branch,
  Location,
  MatchFilters,
  Navigator,
  RouteContext,
  RouteDefinition,
  RouteMatch,
  RoutePreloadFunc,
  RouterContext,
  RouterIntegration,
  RouteSectionProps,
} from "./types";

export interface BaseRouterProps {
  base?: string;
  /** A component that wraps the content of every route. */
  root?: Component<RouteSectionProps>;
  rootPreload?: RoutePreloadFunc;
  singleFlight?: boolean;
  children?: SolidElement | RouteDefinition | RouteDefinition[];
  transformUrl?: (url: string) => string;
  /** @deprecated use rootPreload */
  rootLoad?: RoutePreloadFunc;
}

export const createRouterComponent = (router: RouterIntegration): ((props: BaseRouterProps) => SolidElement) => {
  return (props: BaseRouterProps): SolidElement => {
    const base = untrack(() => props.base) || "";
    const routeDefs = children(() => props.children);
    const branches = createMemo(() => createBranches(routeDefs() as RouteDefinition | RouteDefinition[], base));
    const owner: Owner | null = getOwner();
    const routerState = createRouterContext(router, branches, () => owner, {
      base,
      singleFlight: untrack(() => props.singleFlight),
      transformUrl: untrack(() => props.transformUrl),
    });
    if (router.create) router.create(routerState);
    return (
      <RouterContextObj value={routerState}>
        <RouterTree
          routerState={routerState}
          root={props.root}
          preload={props.rootPreload || props.rootLoad}
          branches={branches()}
        />
      </RouterContextObj>
    );
  };
};

interface RouterTreeProps {
  routerState: RouterContext;
  root?: Component<RouteSectionProps>;
  preload?: RoutePreloadFunc;
  branches: Branch[];
}

function RouterTree(props: RouterTreeProps): SolidElement {
  const routeContent = <Routes routerState={props.routerState} branches={props.branches} />;
  return (
    <Root routerState={props.routerState} root={props.root} preload={props.preload}>
      {routeContent}
    </Root>
  );
}

interface RootProps {
  routerState: RouterContext;
  root?: Component<RouteSectionProps>;
  preload?: RoutePreloadFunc;
  children?: SolidElement;
}

function Root(props: RootProps): SolidElement {
  const routerState = untrack(() => props.routerState);
  const location = routerState.location;
  const params = routerState.params;
  const data = createMemo(() => {
    const preload = props.preload;
    if (!preload) return undefined;
    return untrack(() => {
      setInPreloadFn(true);
      try {
        return preload({ params, location, intent: getIntent() || "initial" });
      } finally {
        setInPreloadFn(false);
      }
    });
  });
  return (
    <Show when={props.root} keyed fallback={props.children}>
      {(RootComp) => (
        <RootComp params={params} location={location} data={data()}>
          {props.children}
        </RootComp>
      )}
    </Show>
  );
}

interface RoutesProps {
  routerState: RouterContext;
  branches: Branch[];
}

function Routes(props: RoutesProps): SolidElement {
  const disposers: (() => void)[] = [];
  let root: RouteContext | undefined;
  let prevMatches: RouteMatch[] | undefined;

  const routeStates = createMemo((prev?: RouteContext[]) => {
    const nextMatches = props.routerState.matches();
    const oldMatches = prevMatches;
    let equal = !!oldMatches && nextMatches.length === oldMatches.length;
    const next: RouteContext[] = [];
    for (let i = 0; i < nextMatches.length; i++) {
      const prevMatch = oldMatches?.[i];
      const nextMatch = nextMatches[i]!;
      if (prev && prevMatch && nextMatch.route.key === prevMatch.route.key) {
        next[i] = prev[i]!;
      } else {
        equal = false;
        // Disposing route roots during a Solid 2 flush stalls the scheduler.
        const oldDispose = disposers[i];
        if (oldDispose) queueMicrotask(oldDispose);
        createRoot((dispose) => {
          disposers[i] = dispose;
          next[i] = createRouteContext(
            props.routerState,
            next[i - 1] || props.routerState.base,
            createOutlet(() => routeStates()[i + 1]),
            () => {
              const routeMatches = props.routerState.matches();
              return routeMatches[i] ?? routeMatches[0]!;
            },
          );
        });
      }
    }
    for (const dispose of disposers.splice(nextMatches.length)) queueMicrotask(dispose);
    prevMatches = nextMatches;
    if (prev && equal) return prev;
    root = next[0];
    return next;
  });

  return createOutlet(() => routeStates() && root)();
}

const createOutlet = (child: () => RouteContext | undefined): (() => SolidElement) => {
  return () => (
    <Show when={child()} keyed>
      {(route) => <RouteContextObj value={route}>{route.outlet()}</RouteContextObj>}
    </Show>
  );
};

export type RouteProps<S extends string = string, T = unknown> = {
  path?: S | S[];
  children?: SolidElement;
  preload?: RoutePreloadFunc<T>;
  matchFilters?: MatchFilters<S>;
  component?: Component<RouteSectionProps<T>>;
  info?: Record<string, unknown>;
  /** @deprecated use preload */
  load?: RoutePreloadFunc<T>;
};

export function Route<S extends string = string, T = unknown>(props: RouteProps<S, T>): SolidElement {
  const childRoutes = children(() => props.children);
  return merge(props, {
    get children() {
      return childRoutes();
    },
  }) as unknown as SolidElement;
}

export type NavigateProps = {
  href: string | ((args: { navigate: Navigator; location: Location }) => string);
  state?: unknown;
};

export function Navigate(props: NavigateProps): null {
  const navigate = useNavigate();
  const location = useLocation();
  createRenderEffect(
    () => {
      const href = props.href;
      const state = props.state;
      const path = typeof href === "function" ? untrack(() => href({ navigate, location })) : href;
      return { path, state };
    },
    ({ path, state }) => {
      navigate(path, { replace: true, state });
    },
  );
  return null;
}
