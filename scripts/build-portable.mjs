#!/usr/bin/env node
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "dist");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const localTsc = resolve(root, "node_modules/.bin/tsc");
const tsc = existsSync(localTsc) ? localTsc : "tsc";
const args = [
  "--noCheck",
  "--rewriteRelativeImportExtensions",
  "--module", "NodeNext",
  "--moduleResolution", "NodeNext",
  "--target", "ES2023",
  "--outDir", out,
  "packages/cli/src/index.ts",
  "apps/portable/server.ts",
  "packages/github-action/src/index.ts"
];
const result = spawnSync(tsc, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
if (result.status !== 0) process.exit(result.status ?? 1);
await cp(resolve(root, "apps/portable/public"), resolve(out, "apps/portable/public"), { recursive: true });
await writeFile(resolve(out, "markprobe"), `#!/usr/bin/env sh\nROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec node "$ROOT/packages/cli/src/index.js" "$@"\n`, { mode: 0o755 });
await writeFile(resolve(out, "markprobe.cmd"), `@echo off\nnode "%~dp0packages\\cli\\src\\index.js" %*\n`);
console.log(`Built dependency-free portable runtime at ${out}`);
