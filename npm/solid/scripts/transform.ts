// Transforms a Solid TSX entry with the Bun JSX plugin so `bun build --compile --aot` can bundle it without loading plugins.
// Usage: bun transform.ts <entry.tsx> <out.js>
//        bun transform.ts --clean <out.js>

import { rmSync } from "node:fs";
import { transformSolid } from "../src/plugin";

const [entry, out] = process.argv.slice(2);
if (!entry || !out) {
  console.error("Usage: bun transform.ts <entry.tsx> <out.js> | bun transform.ts --clean <out.js>");
  process.exit(1);
}

if (entry === "--clean") {
  rmSync(out, { force: true });
} else {
  const source = await Bun.file(entry).text();
  await Bun.write(out, transformSolid(source, entry));
}
