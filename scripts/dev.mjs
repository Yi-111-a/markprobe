#!/usr/bin/env node
import { spawn } from "node:child_process";
const child = spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", "apps/portable/server.ts"], {
  stdio: "inherit",
  env: process.env
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", code => process.exit(code ?? 0));
