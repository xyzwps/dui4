// Bun 插件：把 .tsx/.jsx 按 Solid 通用渲染器模式编译，并改写 JSX 运行时导入到 @nui/solid。
// 注意：solid-js 的响应式构建需要 `bun --conditions=browser`（Bun 默认按 node 条件会加载无响应性的 server 构建）。

import { transformSync } from "@babel/core";
import solidPlugin from "@solidjs/babel-plugin";
import tsPreset from "@babel/preset-typescript";

export function transformSolid(source: string, filename: string): string {
  const result = transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [[tsPreset, { isTSX: true, allExtensions: true }]],
    plugins: [[solidPlugin, { generate: "universal", moduleName: "@nui/solid", dev: false }]],
  });
  if (!result || result.code == null) {
    throw new Error(`[nui] 无法编译 ${filename}`);
  }
  return result.code;
}

export const nuiSolidPlugin: Bun.BunPlugin = {
  name: "nui-solid",
  setup(build) {
    build.onLoad({ filter: /\.(tsx|jsx)$/ }, async (args) => {
      if (args.path.includes("node_modules")) return undefined;
      const source = await Bun.file(args.path).text();
      return { contents: transformSolid(source, args.path), loader: "js" };
    });
  },
};

export default nuiSolidPlugin;

Bun.plugin(nuiSolidPlugin);
