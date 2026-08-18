import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, rm } from "node:fs/promises";

const cli = ["--no-warnings", "--experimental-strip-types", "packages/cli/src/index.ts"];

test("CLI prints version and provider registry", () => {
  const version = spawnSync(process.execPath, [...cli, "--version"], { encoding: "utf8" });
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), "1.0.0");
  const providers = spawnSync(process.execPath, [...cli, "providers"], { encoding: "utf8" });
  assert.equal(providers.status, 0);
  assert.match(providers.stdout, /Claude text watermark/);
  assert.match(providers.stdout, /Local SynthID Text/);
});

test("CLI writes a valid JSON report", async () => {
  const output = "/tmp/markprobe-cli-report.json";
  await rm(output, { force: true });
  const result = spawnSync(process.execPath, [...cli, "scan", "fixtures/text/unicode/zero-width.txt", "--offline", "--json", "--out", output], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(await readFile(output, "utf8"));
  assert.equal(report.schema, "markprobe.report.v1");
  assert.ok(report.evidence.some((item: any) => item.method === "unicode" && item.status === "detected"));
});
