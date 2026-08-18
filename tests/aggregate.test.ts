import test from "node:test";
import assert from "node:assert/strict";
import { aggregateEvidence } from "../packages/core/src/index.ts";
import type { EvidenceItem } from "../packages/contracts/src/index.ts";

const base: EvidenceItem = {
  id: "c2pa",
  method: "c2pa",
  evidenceClass: "cryptographic",
  status: "valid",
  title: "valid",
  explanation: "valid",
  limitations: [],
  raw: { aiSignals: ["trainedAlgorithmicMedia"] }
};

test("valid C2PA AI assertion outranks weaker signals", () => {
  const summary = aggregateEvidence([base]);
  assert.equal(summary.origin, "verified_ai_involvement");
  assert.equal(summary.integrity, "valid");
  assert.equal(summary.headline, "VERIFIED AI INVOLVEMENT");
});

test("invalid provenance is never hidden by a watermark signal", () => {
  const summary = aggregateEvidence([
    { ...base, status: "invalid", raw: {} },
    {
      id: "wm",
      method: "provider_watermark",
      provider: "Mock",
      evidenceClass: "keyed_watermark",
      status: "detected",
      title: "detected",
      explanation: "detected",
      limitations: []
    }
  ]);
  assert.equal(summary.integrity, "invalid");
  assert.equal(summary.headline, "PROVENANCE INVALID");
});
