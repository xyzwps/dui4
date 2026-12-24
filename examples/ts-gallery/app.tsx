import { MemoryRouter, Navigate, Route, type RouteSectionProps } from "@dui4/router";
import { setTheme } from "@dui4/solid";
import { antdTheme, Icon, setAntdTheme, Tag, TitleBar } from "@dui4/ui";
import { createSignal } from "solid-js";
import { Sidebar } from "./components/Sidebar";
import { allPages, type Page } from "./pages";

type ThemeMode = "light" | "dark" | "system";

const NEXT_MODE: Record<ThemeMode, ThemeMode> = { light: "dark", dark: "system", system: "light" };
const MODE_ICON: Record<ThemeMode, "sun" | "moon" | "sun-moon"> = {
  light: "sun",
  dark: "moon",
  system: "sun-moon",
};

function PageRoute(props: { page: Page }) {
  const t = () => antdTheme();
  return (
    <scroll
      grow={1}
      width="100%"
      padding={{ top: 28, right: 32, bottom: 32, left: 32 }}
      gap={20}
      background={t().bgLayout}
    >
      <view direction="column" gap={6} width="100%">
        <view direction="row" align="center" gap={10}>
          <text fontSize={24} fontWeight={600} color={t().heading} lineHeight={32} wrap={false}>
            {props.page.title}
          </text>
          <Tag color="info">{props.page.group}</Tag>
        </view>
        <text fontSize={t().fontSize} color={t().textSecondary} lineHeight={t().lineHeight}>
          {props.page.description}
        </text>
      </view>
      {props.page.content()}
    </scroll>
  );
}

function GalleryLayout(props: RouteSectionProps) {
  const t = () => antdTheme();
  const [mode, setMode] = createSignal<ThemeMode>("light");

  const cycleMode = () => {
    const next = NEXT_MODE[mode()];
    setMode(next);
    setTheme(next);
    setAntdTheme(next);
  };

  const themeToggle = () => (
    <button
      onPress={cycleMode}
      width={36}
      height={36}
      padding={0}
      margin={{ top: 0, right: 4, bottom: 0, left: 0 }}
      radius={6}
      justify="center"
      background={{
        normal: t().bgContainer,
        hover: t().fillSecondary,
        active: t().fillTertiary,
      }}
    >
      <Icon name={MODE_ICON[mode()]} size={16} />
    </button>
  );

  // A tiny explicit basis keeps wide page content from shrinking the sidebar.
  return (
    <view direction="column" width="100%" height="100%" background={t().bgLayout}>
      <TitleBar title="dui4 · Ant Design Gallery" extra={themeToggle()} />
      <view direction="row" grow={1} width="100%" height={1} background={t().bgLayout}>
        <Sidebar />
        <view width={1} height="100%" background={t().borderSecondary} />
        <view direction="column" grow={1} width={1} height="100%">
          {props.children}
        </view>
      </view>
    </view>
  );
}

function RedirectToPrimitives() {
  return <Navigate href="/primitives" />;
}

export function App() {
  return (
    <MemoryRouter root={GalleryLayout}>
      <Route path="/" component={RedirectToPrimitives} />
      {allPages.map((page) => (
        <Route path={`/${page.key}`} component={() => <PageRoute page={page} />} />
      ))}
      <Route path="/*" component={RedirectToPrimitives} />
    </MemoryRouter>
  );
}
