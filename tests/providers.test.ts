import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { detectClaudeWatermark, detectSynthId } from "../packages/core/src/index.ts";

test("unconfigured provider adapters are explicit rather than negative", async () => {
  const oldClaude = process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL;
  const oldSynth = process.env.MARKPROBE_SYNTHID_URL;
  delete process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL;
  delete process.env.MARKPROBE_SYNTHID_URL;
  try {
    assert.equal((await detectClaudeWatermark("sample")).status, "unavailable");
    assert.equal((await detectSynthId("sample")).status, "unavailable");
  } finally {
    if (oldClaude) process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL = oldClaude;
    if (oldSynth) process.env.MARKPROBE_SYNTHID_URL = oldSynth;
  }
});

test("Claude adapter normalizes an authorized detector response", async () => {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ status: "positive", score: 0.93, threshold: 0.8, detector_version: "mock-contract-v1", key_id: "test-key" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const previous = process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL;
  process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL = `http://127.0.0.1:${address.port}`;
  try {
    const evidence = await detectClaudeWatermark("transport contract test");
    assert.equal(evidence.status, "detected");
    assert.equal(evidence.score, 0.93);
    assert.equal(evidence.detectorVersion, "mock-contract-v1");
  } finally {
    if (previous) process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL = previous;
    else delete process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("SynthID adapter preserves exact-profile limitations", async () => {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      status: "insufficient",
      token_count: 64,
      threshold: 0.817,
      key_id: "gpt2-dev-v1-local-key",
      explanation: "At least 128 tokens are required."
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const previous = process.env.MARKPROBE_SYNTHID_URL;
  process.env.MARKPROBE_SYNTHID_URL = `http://127.0.0.1:${address.port}`;
  try {
    const evidence = await detectSynthId("short sample");
    assert.equal(evidence.status, "insufficient");
    assert.match(evidence.limitations.join(" "), /configured local profile/i);
  } finally {
    if (previous) process.env.MARKPROBE_SYNTHID_URL = previous;
    else delete process.env.MARKPROBE_SYNTHID_URL;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
