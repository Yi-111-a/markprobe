import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyzeMetadata } from "../packages/core/src/index.ts";

test("plain structural PNG fields do not become provenance signals", async () => {
  const data = await readFile(new URL("../fixtures/media/bare.png", import.meta.url));
  const result = analyzeMetadata(data, "image/png", "bare.png");
  assert.equal(result.evidence.status, "not_detected");
  assert.equal((result.evidence.raw as any).flattened.width, 640);
});

test("AI workflow metadata is surfaced only as supporting evidence", async () => {
  const data = await readFile(new URL("../fixtures/media/ai-metadata.png", import.meta.url));
  const result = analyzeMetadata(data, "image/png", "ai-metadata.png");
  assert.equal(result.evidence.status, "detected");
  assert.equal(result.evidence.evidenceClass, "metadata");
  const signals = (result.evidence.raw as any).fields.generatorSignals;
  assert.ok(signals.some((signal: any) => signal.label === "ComfyUI"));
});
