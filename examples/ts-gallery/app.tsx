import { For, createSignal } from "solid-js";
import { setTheme } from "@dui4/solid";
import { antdTheme, setAntdTheme, Tag } from "@dui4/ui";
import { Sidebar } from "./components/Sidebar";
import { findPage, type Page } from "./pages";

function PageOutlet(props: { page: Page }) {
  return props.page.content();
}

export function App() {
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
