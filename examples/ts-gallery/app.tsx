import { MemoryRouter, Navigate, Route, type RouteSectionProps } from "@dui4/router";
import { setTheme } from "@dui4/solid";
import { antdTheme, setAntdTheme, Tag, TitleBar } from "@dui4/ui";
import { createSignal } from "solid-js";
import { Sidebar } from "./components/Sidebar";
import { allPages, type Page } from "./pages";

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
  const [dark, setDark] = createSignal(false);

  const toggleMode = () => {
    const next = dark() ? "light" : "dark";
    setDark(!dark());
    setTheme(next);
    setAntdTheme(next);
  };

  // A tiny explicit basis keeps wide page content from shrinking the sidebar.
  return (
    <view direction="column" width="100%" height="100%" background={t().bgLayout}>
      <TitleBar title="dui4 · Ant Design Gallery" />
      <view direction="row" grow={1} width="100%" height={1} background={t().bgLayout}>
        <Sidebar dark={dark()} onToggleMode={toggleMode} />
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
