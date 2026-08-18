import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyzeC2pa } from "../packages/core/src/index.ts";

test("byte markers never become cryptographic verification", async () => {
  const data = await readFile(new URL("../fixtures/media/c2pa-marker-unverified.png", import.meta.url));
  const result = await analyzeC2pa({ buffer: data, mime: "image/png" });
  assert.notEqual(result.evidence.status, "valid");
  if (!result.available) {
    assert.equal(result.evidence.status, "detected");
    assert.match(result.evidence.title, /verification unavailable/i);
  }
});
