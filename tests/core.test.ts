import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aggregateEvidence, analyzeC2pa, analyzeMetadata, analyzeUnicode, formatReport, isBlockedAddress, scanFile, scanText } from "../packages/core/src/index.ts";
import type { EvidenceItem } from "../packages/contracts/src/index.ts";

test("Unicode inspector finds targeted hidden characters without claiming an AI watermark", () => {
  const result = analyzeUnicode("e\u200Bvidence \u2066isolated\u2069");
  assert.equal(result.evidence.status, "detected");
  assert.equal(result.evidence.evidenceClass, "metadata");
  assert.ok(result.signals.some(signal => signal.id === "zero_width"));
  assert.match(result.evidence.limitations.join(" "), /statistical/i);
});

test("offline text scan is conservative about unavailable keyed detectors", async () => {
  const report = await scanText("A normal test sentence.", { offline: true });
  assert.equal(report.summary.origin, "unknown");
  assert.equal(report.summary.headline, "INCONCLUSIVE");
  assert.equal(report.evidence.filter(item => item.evidenceClass === "keyed_watermark").every(item => item.status === "unavailable"), true);
});

test("metadata adapter extracts PNG text and generator signals", async () => {
  const buffer = await readFile("fixtures/media/ai-metadata.png");
  const result = analyzeMetadata(buffer, "image/png", "ai-metadata.png");
  assert.equal(result.evidence.status, "detected");
  assert.equal((result.metadata as any).text.Software, "ComfyUI");
  assert.ok((result.metadata as any).generatorSignals.some((item: any) => item.label === "ComfyUI"));
});

test("C2PA marker fallback never claims cryptographic validation", async () => {
  const buffer = await readFile("fixtures/media/c2pa-marker-unverified.png");
  const result = await analyzeC2pa({ buffer, mime: "image/png" });
  if (!result.available) {
    assert.equal(result.evidence.status, "detected");
    assert.match(result.evidence.title, /verification unavailable/i);
  } else {
    assert.notEqual(result.evidence.status, "invalid");
  }
});

test("file scan emits reproducible report and supporting-signal assessment", async () => {
  const report = await scanFile("fixtures/media/ai-metadata.png", { offline: true });
  assert.equal(report.schema, "markprobe.report.v1");
  assert.equal(report.input.mime, "image/png");
  assert.equal(report.summary.origin, "signal_found");
  assert.match(report.reproducibility.command, /markprobe scan/);
});

test("invalid provenance takes precedence in aggregation", () => {
  const evidence: EvidenceItem[] = [{
    id: "c2pa", method: "c2pa", evidenceClass: "cryptographic", status: "invalid",
    title: "invalid", explanation: "bad", limitations: []
  }];
  const summary = aggregateEvidence(evidence);
  assert.equal(summary.integrity, "invalid");
  assert.equal(summary.headline, "PROVENANCE INVALID");
});

test("report serializers keep the interpretation boundary", async () => {
  const report = await scanText("plain", { offline: true });
  for (const format of ["json", "markdown", "html", "sarif"] as const) {
    const rendered = formatReport(report, format);
    assert.ok(rendered.length > 100);
  }
  assert.match(formatReport(report, "markdown"), /not proof of human authorship/i);
});

test("SSRF guard blocks private and reserved addresses", () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.4", "::1", "fc00::1", "2001:db8::1"]) {
    assert.equal(isBlockedAddress(address), true, address);
  }
  assert.equal(isBlockedAddress("8.8.8.8"), false);
});
