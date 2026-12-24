// Bun plugin: compiles .tsx/.jsx in Solid universal renderer mode and rewrites JSX runtime imports to @dui4/solid.
// Note: solid-js's reactive build requires `bun --conditions=browser` (Bun defaults to the node condition and loads the non-reactive server build).

import { transformSync } from "@babel/core";
import solidPlugin from "@solidjs/babel-plugin";
import tsPreset from "@babel/preset-typescript";

export function transformSolid(source: string, filename: string): string {
  const result = transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [[tsPreset, { isTSX: true, allExtensions: true }]],
    plugins: [[solidPlugin, { generate: "universal", moduleName: "@dui4/solid", dev: false }]],
  });
  if (!result || result.code == null) {
    throw new Error(`[dui4] 无法编译 ${filename}`);
  }
  return result.code;
}

export const dui4SolidPlugin: Bun.BunPlugin = {
  name: "dui4-solid",
  setup(build) {
    build.onLoad({ filter: /\.(tsx|jsx)$/ }, async (args) => {
      if (args.path.includes("node_modules")) return undefined;
      const source = await Bun.file(args.path).text();
      return { contents: transformSolid(source, args.path), loader: "js" };
    });
  },
};

export default dui4SolidPlugin;

Bun.plugin(dui4SolidPlugin);
