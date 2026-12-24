// Bundles an example entry into one IIFE script for the QuickJS runtime.
// Usage: bun bundle.ts <entry> <outfile>

import { mkdirSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { dui4SolidPlugin } from "../src/plugin";

const [entryArg, outArg] = process.argv.slice(2);
if (!entryArg || !outArg) {
  console.error("Usage: bun bundle.ts <entry> <outfile>");
  process.exit(1);
}

const entry = resolve(entryArg);
const outFile = resolve(outArg);
mkdirSync(dirname(outFile), { recursive: true });

const result = await Bun.build({
  entrypoints: [entry],
  outdir: dirname(outFile),
  naming: basename(outFile),
  format: "iife",
  target: "browser",
  conditions: ["browser"],
  minify: false,
  plugins: [dui4SolidPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
