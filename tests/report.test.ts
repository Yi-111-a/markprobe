import test from "node:test";
import assert from "node:assert/strict";
import { formatReport, scanText } from "../packages/core/src/index.ts";

test("offline text scan stays explicitly inconclusive", async () => {
  const report = await scanText("A test note.", { offline: true });
  assert.equal(report.schema, "markprobe.report.v1");
  assert.equal(report.summary.origin, "unknown");
  assert.match(report.summary.explanation, /not proof of human authorship/i);
  assert.equal(report.evidence.filter((item) => item.evidenceClass === "keyed_watermark").every((item) => item.status === "unavailable"), true);
});

test("exports JSON, Markdown, HTML and SARIF", async () => {
  const report = await scanText("A\u200Btest note.", { offline: true });
  assert.match(formatReport(report, "json"), /markprobe\.report\.v1/);
  assert.match(formatReport(report, "markdown"), /# MarkProbe report/);
  assert.match(formatReport(report, "html"), /<!doctype html>/i);
  assert.match(formatReport(report, "sarif"), /2\.1\.0/);
});
