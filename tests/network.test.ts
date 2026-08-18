import test from "node:test";
import assert from "node:assert/strict";
import { isBlockedAddress, validatePublicHttpUrl } from "../packages/core/src/index.ts";

test("blocks private, loopback, metadata and documentation ranges", () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1", "::1", "fc00::1", "2001:db8::1"]) {
    assert.equal(isBlockedAddress(address), true, address);
  }
  assert.equal(isBlockedAddress("8.8.8.8"), false);
  assert.equal(isBlockedAddress("2606:4700:4700::1111"), false);
});

test("rejects credentialed and non-HTTP URLs before fetching", async () => {
  await assert.rejects(validatePublicHttpUrl(new URL("file:///etc/passwd")), /Only http/);
  await assert.rejects(validatePublicHttpUrl(new URL("https://user:pass@example.com")), /credentials/);
  await assert.rejects(validatePublicHttpUrl(new URL("http://localhost")), /Localhost/);
});
