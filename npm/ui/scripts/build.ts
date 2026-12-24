// Bundle @dui4/ui with the Solid JSX plugin and emit a single ESM entry; declaration files are emitted separately by tsc.

import { dui4SolidPlugin } from "@dui4/solid/plugin";

const root = `${import.meta.dir}/..`;
const result = await Bun.build({
  entrypoints: [`${root}/src/index.ts`],
  outdir: `${root}/dist`,
  target: "bun",
  format: "esm",
  conditions: ["browser"],
  plugins: [dui4SolidPlugin],
  external: [
    "@dui4/solid",
    "@dui4/solid/*",
    "@dui4/core",
    "@dui4/core/*",
    "solid-js",
    "solid-js/*",
  ],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log("Built @dui4/ui to npm/ui/dist");
