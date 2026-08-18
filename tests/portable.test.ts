import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 39217;

test("portable server serves UI and scan API", { timeout: 25_000 }, async () => {
  const child = spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", "apps/portable/server.ts"], {
    env: { ...process.env, MARKPROBE_PORT: String(port), MARKPROBE_HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    await waitForServer();
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /INSPECT THE EVIDENCE/i);
    const scan = await fetch(`http://127.0.0.1:${port}/api/scan/text`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "hidden\u200Bsignal", offline: true })
    });
    assert.equal(scan.status, 200);
    const report = await scan.json() as any;
    assert.equal(report.schema, "markprobe.report.v1");
    assert.ok(report.evidence.some((item: any) => item.method === "unicode" && item.status === "detected"));
  } finally {
    child.kill("SIGTERM");
  }

  async function waitForServer() {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (response.ok) return;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    throw new Error("portable server did not start");
  }
});
