import test from "node:test";
import assert from "node:assert/strict";
import { analyzeUnicode } from "../packages/core/src/index.ts";

test("detects zero-width and bidi controls without claiming a provider watermark", () => {
  const result = analyzeUnicode("alpha\u200Bbeta\u2066gamma\u2069");
  assert.equal(result.evidence.status, "detected");
  assert.equal(result.evidence.evidenceClass, "metadata");
  assert.equal(result.evidence.method, "unicode");
  assert.ok(result.signals.some((signal) => signal.id === "zero_width"));
  assert.ok(result.signals.some((signal) => signal.id === "bidi_control"));
});

test("clean text remains negative only for the Unicode adapter", () => {
  const result = analyzeUnicode("ordinary visible text");
  assert.equal(result.evidence.status, "not_detected");
  assert.match(result.evidence.explanation, /did not find/i);
});
