// Single-file bundling script for Solid examples: the Bun build CLI does not read preload plugins from bunfig, so use the programmatic build API.

import { nuiSolidPlugin } from "../src/plugin";

const entry = process.argv[2];
const outfile = process.argv[3];
if (!entry || !outfile) {
  console.error("用法：bun npm/solid/scripts/pack.ts <入口> <输出文件>");
  process.exit(1);
}

const result = await Bun.build({
  entrypoints: [entry],
  plugins: [nuiSolidPlugin],
  conditions: ["browser"],
  compile: { outfile },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`已打包 ${outfile}`);
