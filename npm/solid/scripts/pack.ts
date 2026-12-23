// Solid 例子的单文件打包脚本：Bun build CLI 不读 bunfig 的 preload 插件，因此用编程式构建。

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
