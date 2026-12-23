import { test } from "node:test";
import assert from "node:assert/strict";
import { release } from "../../cli/toolchain/release.mjs";

test("all supported hosts select a specific Blood release with a fixed size and checksum", () => {
  const hashes = new Set();
  for (const [platform, arch, target, size] of [
    ["darwin", "arm64", "macos-arm64", 121604720],
    ["linux", "arm64", "linux-arm64", 122922046],
    ["linux", "x64", "linux-x86_64", 125343511],
  ]) {
    const pin = release(platform, arch);
    assert.equal(pin.version, "0.0.19");
    assert.equal(
      pin.url,
      "https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-" +
        target +
        ".tar.gz",
    );
    assert.equal(pin.bytes, size);
    assert.match(pin.sha256, /^[a-f0-9]{64}$/);
    hashes.add(pin.sha256);
  }
  assert.equal(hashes.size, 3);
  assert.throws(() => release("darwin", "x64"), /no pinned Blood/);
  assert.throws(() => release("win32", "x64"), /supported host/);
});
