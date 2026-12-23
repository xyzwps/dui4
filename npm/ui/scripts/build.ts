// Bundle @nui/ui with the Solid JSX plugin and emit a single ESM entry; declaration files are emitted separately by tsc.

import { nuiSolidPlugin } from "@nui/solid/plugin";

const root = `${import.meta.dir}/..`;
const result = await Bun.build({
  entrypoints: [`${root}/src/index.ts`],
  outdir: `${root}/dist`,
  target: "bun",
  format: "esm",
  conditions: ["browser"],
  plugins: [nuiSolidPlugin],
  external: [
    "@nui/solid",
    "@nui/solid/*",
    "@nui/core",
    "@nui/core/*",
    "solid-js",
    "solid-js/*",
  ],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log("Built @nui/ui to npm/ui/dist");
