import test from "node:test";
import assert from "node:assert/strict";
import { detectMime } from "../packages/core/src/index.ts";

test("detects PNG and PDF by signature", () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  assert.deepEqual(detectMime(png, "wrong.txt"), {
    mime: "image/png",
    extension: ".png",
    confidence: "signature"
  });
  const pdf = Buffer.from("%PDF-1.7\n", "ascii");
  assert.equal(detectMime(pdf, "file.bin").mime, "application/pdf");
});

test("falls back to text and extension safely", () => {
  assert.equal(detectMime(Buffer.from("hello"), "note.md").mime, "text/markdown");
  assert.equal(detectMime(Buffer.from([0, 1, 2]), "blob.bin").mime, "application/octet-stream");
});
