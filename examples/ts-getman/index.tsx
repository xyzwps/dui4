import { AbortController, DOMException, decodeUtf8, fetch, URL } from "@dui4/fetch";
import { listFonts, mount, setTheme } from "@dui4/solid";
import {
  Alert,
  type AntdThemeSetting,
  antdTheme,
  Button,
  Card,
  Input,
  Select,
  type SelectOption,
  setAntdTheme,
  Tag,
} from "@dui4/ui";
import { createSignal, For, Show } from "solid-js";

const METHODS: SelectOption[] = [
  { label: "GET", value: "GET" },
  { label: "POST", value: "POST" },
  { label: "PUT", value: "PUT" },
  { label: "PATCH", value: "PATCH" },
  { label: "DELETE", value: "DELETE" },
  { label: "HEAD", value: "HEAD" },
];

const GENERIC_FONT_OPTIONS: SelectOption[] = [
  { label: "等宽字体 (monospace)", value: "monospace", fontFamily: "monospace" },
  { label: "默认字体 (sans-serif)", value: "sans-serif", fontFamily: "sans-serif" },
  { label: "衬线字体 (serif)", value: "serif", fontFamily: "serif" },
];

function buildFontOptions(): SelectOption[] {
  const options = GENERIC_FONT_OPTIONS.slice();
  const seen = new Set(options.map((option) => String(option.value).toLowerCase()));
  for (const name of listFonts()) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ label: name, value: name, fontFamily: name });
  }
  return options;
}

interface ResponseData {
  status: number;
  statusText: string;
  url: string;
  durationMs: number;
  size: number;
  headers: [string, string][];
  body: string;
}

function parseHeaders(text: string): { pairs: [string, string][]; error: string } {
  const pairs: [string, string][] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === "" || line.startsWith("#")) continue;
    const index = line.indexOf(":");
    if (index <= 0) {
      return { pairs, error: `请求头第 ${i + 1} 行格式无效，应为 Key: Value` };
    }
    const name = line.slice(0, index).trim();
    if (name === "") {
      return { pairs, error: `请求头第 ${i + 1} 行缺少名称` };
    }
    pairs.push([name, line.slice(index + 1).trim()]);
  }
  return { pairs, error: "" };
}

function normalizeUrl(input: string): string {
  const text = input.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) return text;
  return `https://${text}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatBody(text: string, contentType: string): string {
  if (!/json/i.test(contentType)) return text;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function statusColor(status: number): "success" | "info" | "warning" | "error" {
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "info";
  if (status >= 400 && status < 500) return "warning";
  return "error";
}

interface SettingsPageProps {
  mode: AntdThemeSetting;
  onModeChange: (mode: AntdThemeSetting) => void;
  fontFamily: string;
  fontOptions: SelectOption[];
  onFontFamilyChange: (fontFamily: string) => void;
}

function SettingsPage(props: SettingsPageProps) {
  const t = () => antdTheme();

  return (
    <Card width="100%" padding={16}>
      <view direction="column" gap={16} width="100%">
        <view direction="column" gap={6} width="100%">
          <text fontSize={14} fontWeight={600} color={t().heading} lineHeight={22} wrap={false}>
            主题
          </text>
          <text fontSize={12} color={t().textSecondary} lineHeight={18} wrap={true}>
            切换亮色、暗色或跟随系统。
          </text>
          <view direction="row" gap={8}>
            <Button type={props.mode === "light" ? "primary" : "default"} onClick={() => props.onModeChange("light")}>
              亮色
            </Button>
            <Button type={props.mode === "dark" ? "primary" : "default"} onClick={() => props.onModeChange("dark")}>
              暗色
            </Button>
            <Button
              type={props.mode === "system" ? "primary" : "default"}
              onClick={() => props.onModeChange("system")}
            >
              跟随系统
            </Button>
          </view>
        </view>

        <view width="100%" height={1} background={t().borderSecondary} />

        <view direction="column" gap={6} width="100%">
          <text fontSize={14} fontWeight={600} color={t().heading} lineHeight={22} wrap={false}>
            字体
          </text>
          <text fontSize={12} color={t().textSecondary} lineHeight={18} wrap={true}>
            应用于请求输入与响应展示，其他界面元素保持默认字体。
          </text>
          <Select
            value={props.fontFamily}
            options={props.fontOptions}
            onChange={(value) => props.onFontFamilyChange(String(value))}
            width={240}
            virtual
          />
          <view
            direction="column"
            gap={4}
            width="100%"
            background={t().fillAlter}
            padding={12}
            radius={t().borderRadius}
            border={{ width: 1, color: t().borderSecondary }}
          >
            <text fontSize={13} color={t().text} lineHeight={20} wrap={true} fontFamily={props.fontFamily}>
              GET https://httpbin.org/get
            </text>
            <text fontSize={13} color={t().textSecondary} lineHeight={20} wrap={true} fontFamily={props.fontFamily}>
              {`{"hello": "dui4"}`}
            </text>
          </view>
        </view>
      </view>
    </Card>
  );
}

function App() {
  const t = () => antdTheme();
  const [page, setPage] = createSignal<"main" | "settings">("main");
  const [mode, setMode] = createSignal<AntdThemeSetting>("system");
  const [fontFamily, setFontFamily] = createSignal("monospace");
  const fontOptions = buildFontOptions();
  const [method, setMethod] = createSignal("GET");
  const [url, setUrl] = createSignal("https://httpbin.org/get");
  const [headersText, setHeadersText] = createSignal("");
  const [bodyText, setBodyText] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [result, setResult] = createSignal<ResponseData | null>(null);
  const [tab, setTab] = createSignal<"body" | "headers">("body");

  const changeMode = (next: AntdThemeSetting) => {
    setMode(next);
    setTheme(next);
    setAntdTheme(next);
  };

  let controller: AbortController | null = null;

  const canSendBody = () => method() !== "GET" && method() !== "HEAD";

  const send = async (submittedUrl?: string): Promise<void> => {
    if (loading()) return;
    const rawUrl = (submittedUrl ?? url()).trim();
    if (rawUrl === "") {
      setError("请输入请求 URL");
      setResult(null);
      return;
    }

    const parsedHeaders = parseHeaders(headersText());
    if (parsedHeaders.error !== "") {
      setError(parsedHeaders.error);
      setResult(null);
      return;
    }

    const pairs = parsedHeaders.pairs.slice();
    const requestBody = canSendBody() && bodyText().length > 0 ? bodyText() : undefined;
    if (requestBody !== undefined && !pairs.some(([name]) => name.toLowerCase() === "content-type")) {
      let isJson = false;
      try {
        JSON.parse(requestBody);
        isJson = true;
      } catch {
        isJson = false;
      }
      if (isJson) pairs.push(["content-type", "application/json;charset=UTF-8"]);
    }

    let requestUrl: string;
    try {
      requestUrl = new URL(normalizeUrl(rawUrl)).href;
    } catch {
      setError("URL 格式无效，请输入完整的 http(s) 地址");
      setResult(null);
      return;
    }

    const ctrl = new AbortController();
    controller = ctrl;
    setLoading(true);
    setError("");
    setResult(null);
    setTab("body");
    const started = performance.now();

    try {
      const response = await fetch(requestUrl, {
        method: method(),
        headers: pairs,
        body: requestBody,
        signal: ctrl.signal,
        timeoutMs: 30_000,
      });
      const bytes = await response.bytes();
      const durationMs = Math.round(performance.now() - started);
      const body = formatBody(decodeUtf8(bytes), response.headers.get("content-type") ?? "");
      setResult({
        status: response.status,
        statusText: response.statusText,
        url: response.url,
        durationMs,
        size: bytes.length,
        headers: [...response.headers.entries()],
        body,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("请求已取消");
      } else if (err instanceof DOMException && err.name === "TimeoutError") {
        setError("请求超时（30 秒）");
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (controller === ctrl) controller = null;
      setLoading(false);
    }
  };

  const cancel = () => {
    controller?.abort();
  };

  return (
    <view
      direction="column"
      width="100%"
      height="100%"
      background={t().bgLayout}
      padding={{ top: 20, right: 24, bottom: 20, left: 24 }}
      gap={14}
    >
      <view direction="row" align="center" justify="space-between" width="100%">
        <view direction="column" gap={2}>
          <text fontSize={22} fontWeight={700} color={t().heading} lineHeight={30} wrap={false}>
            {page() === "main" ? "dui4 Getman" : "设置"}
          </text>
          <text fontSize={13} color={t().textSecondary} lineHeight={20} wrap={false}>
            {page() === "main" ? "简易 Postman 替代 · 专注发送 HTTP 请求，不保存历史记录" : "主题与输入输出字体"}
          </text>
        </view>
        <view direction="row" align="center" gap={8}>
          <Tag color="primary">@dui4/fetch</Tag>
          <Button size="small" onClick={() => setPage(page() === "main" ? "settings" : "main")}>
            {page() === "main" ? "设置" : "返回主页面"}
          </Button>
        </view>
      </view>

      <Show
        when={page() === "main"}
        fallback={
          <SettingsPage
            mode={mode()}
            onModeChange={changeMode}
            fontFamily={fontFamily()}
            fontOptions={fontOptions}
            onFontFamilyChange={setFontFamily}
          />
        }
      >
        <view direction="column" grow={1} width="100%" gap={14}>
          <Card width="100%" padding={16}>
            <view direction="column" gap={12} width="100%">
              <view direction="row" align="center" gap={8} width="100%">
                <Select
                  value={method()}
                  options={METHODS}
                  onChange={(value) => setMethod(String(value))}
                  width={112}
                  size="large"
                  disabled={loading()}
                />
                <Input
                  value={url()}
                  onChange={setUrl}
                  onSubmit={(text) => {
                    void send(text);
                  }}
                  placeholder="https://httpbin.org/get"
                  size="large"
                  grow={1}
                  fontFamily={fontFamily()}
                />
                <Button
                  type="primary"
                  size="large"
                  disabled={loading() || url().trim() === ""}
                  onClick={() => {
                    void send();
                  }}
                >
                  {loading() ? "发送中…" : "发送"}
                </Button>
                <Show when={loading()}>
                  <Button size="large" danger onClick={cancel}>
                    取消
                  </Button>
                </Show>
              </view>

              <view direction="row" gap={12} width="100%" align="start">
                <view direction="column" gap={4} grow={1} width={1}>
                  <text fontSize={12} color={t().textSecondary} lineHeight={18} wrap={false}>
                    请求头（每行一个 Key: Value，# 开头为注释）
                  </text>
                  <Input.TextArea
                    value={headersText()}
                    onChange={setHeadersText}
                    placeholder={"Content-Type: application/json\nAuthorization: Bearer ..."}
                    size="small"
                    height={88}
                    width="100%"
                    fontFamily={fontFamily()}
                  />
                </view>
                <view direction="column" gap={4} grow={1} width={1}>
                  <text fontSize={12} color={t().textSecondary} lineHeight={18} wrap={false}>
                    {canSendBody() ? "请求体（JSON 自动带上 Content-Type）" : "请求体（GET / HEAD 不发送请求体）"}
                  </text>
                  <Input.TextArea
                    value={bodyText()}
                    onChange={setBodyText}
                    placeholder={
                      canSendBody() ? '{\n  "hello": "dui4"\n}' : "切换为 POST / PUT / PATCH 等方法后可填写请求体"
                    }
                    size="small"
                    height={88}
                    width="100%"
                    fontFamily={fontFamily()}
                  />
                </view>
              </view>

              <text fontSize={12} color={t().textTertiary} lineHeight={18} wrap={true}>
                支持 http(s) 地址，省略协议时默认补全 https://；按 Enter 或点击发送，不记录历史请求。
              </text>
            </view>
          </Card>

          <view
            direction="column"
            grow={1}
            width="100%"
            background={t().bgContainer}
            radius={t().borderRadiusLG}
            border={{ width: 1, color: t().borderSecondary }}
            padding={16}
            gap={10}
          >
            <text fontSize={16} fontWeight={600} color={t().heading} lineHeight={24} wrap={false}>
              响应
            </text>

            <Show when={result() !== null}>
              <view direction="row" align="center" gap={8} width="100%">
                <Tag color={statusColor(result()!.status)}>{`${result()!.status} ${result()!.statusText}`.trim()}</Tag>
                <view direction="column" grow={1} width={1}>
                  <text fontSize={12} color={t().textSecondary} lineHeight={18} wrap={true}>
                    {`${result()!.durationMs} ms · ${formatSize(result()!.size)} · ${result()!.url}`}
                  </text>
                </view>
              </view>

              <view direction="row" align="center" gap={6} width="100%">
                <Button type={tab() === "body" ? "primary" : "text"} size="small" onClick={() => setTab("body")}>
                  响应体
                </Button>
                <Button type={tab() === "headers" ? "primary" : "text"} size="small" onClick={() => setTab("headers")}>
                  {`响应头 (${result()!.headers.length})`}
                </Button>
              </view>

              <scroll
                grow={1}
                height={1}
                width="100%"
                background={t().fillAlter}
                radius={t().borderRadius}
                padding={12}
                gap={4}
              >
                <Show when={tab() === "body"}>
                  <text fontSize={13} color={t().text} lineHeight={20} wrap={true} fontFamily={fontFamily()}>
                    {result()!.body === "" ? "(空响应体)" : result()!.body}
                  </text>
                </Show>
                <Show when={tab() === "headers"}>
                  <For each={result()!.headers}>
                    {([name, value]) => (
                      <view direction="row" gap={8} width="100%" align="start">
                        <text
                          fontSize={12}
                          color={t().textSecondary}
                          lineHeight={18}
                          wrap={false}
                          fontFamily={fontFamily()}
                        >
                          {`${name}:`}
                        </text>
                        <view direction="column" grow={1} width={1}>
                          <text fontSize={12} color={t().text} lineHeight={18} wrap={true} fontFamily={fontFamily()}>
                            {value}
                          </text>
                        </view>
                      </view>
                    )}
                  </For>
                  <Show when={result()!.headers.length === 0}>
                    <text fontSize={13} color={t().textSecondary} lineHeight={20} wrap={true}>
                      (无响应头)
                    </text>
                  </Show>
                </Show>
              </scroll>
            </Show>

            <Show when={error() !== ""}>
              <Alert type="error" showIcon message="请求失败" description={error()} />
            </Show>

            <Show when={!loading() && error() === "" && result() === null}>
              <view direction="column" grow={1} width="100%" align="center" justify="center" gap={6}>
                <text fontSize={15} color={t().textSecondary} lineHeight={22} wrap={false}>
                  响应内容会显示在这里
                </text>
                <text fontSize={12} color={t().textTertiary} lineHeight={18} wrap={false}>
                  输入 URL 后按 Enter 或点击“发送”
                </text>
              </view>
            </Show>

            <Show when={loading() && result() === null}>
              <view direction="column" grow={1} width="100%" align="center" justify="center" gap={6}>
                <text fontSize={15} color={t().textSecondary} lineHeight={22} wrap={false}>
                  正在发送请求，等待响应…
                </text>
              </view>
            </Show>
          </view>
        </view>
      </Show>
    </view>
  );
}

setAntdTheme("system");

mount(App, { title: "dui4 Getman", width: 1100, height: 760, theme: "system" });
