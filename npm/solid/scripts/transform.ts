// Transforms Solid TSX sources with the Bun JSX plugin so `bun build --compile --aot` can bundle them without loading plugins.
// Usage: bun transform.ts <src-dir> <out-dir>
//        bun transform.ts --clean <out-dir>

import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { transformSolid } from "../src/plugin";

const [srcDir, outDir] = process.argv.slice(2);
if (!srcDir || !outDir) {
  console.error("Usage: bun transform.ts <src-dir> <out-dir> | bun transform.ts --clean <out-dir>");
  process.exit(1);
}

if (srcDir === "--clean") {
  rmSync(resolve(outDir), { recursive: true, force: true });
} else {
  const srcRoot = resolve(srcDir);
  const outRoot = resolve(outDir);
  transformDir(srcRoot, outRoot, srcRoot);
}

function transformDir(srcRoot: string, outRoot: string, dir: string) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      transformDir(srcRoot, outRoot, path);
      continue;
    }

    const rel = relative(srcRoot, path);
    if (path.endsWith(".tsx")) {
      const outPath = join(outRoot, `${rel.slice(0, -".tsx".length)}.js`);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, transformSolid(readFileSync(path, "utf8"), path));
    } else if (path.endsWith(".ts")) {
      const outPath = join(outRoot, rel);
      mkdirSync(dirname(outPath), { recursive: true });
      copyFileSync(path, outPath);
    }
  }
}
