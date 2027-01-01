import { test } from "node:test";
import assert from "node:assert/strict";
import { release, supportsCompiler } from "../../cli/toolchain/release.mjs";

test("all supported hosts select a specific Blood release with a fixed size and checksum", () => {
  const hashes = new Set();
  for (const [platform, arch, target, size] of [
    ["darwin", "arm64", "macos-arm64", 144471951],
    ["linux", "arm64", "linux-arm64", 147749385],
    ["linux", "x64", "linux-x86_64", 149681457],
  ]) {
    const pin = release(platform, arch);
    assert.equal(pin.version, "0.0.28");
    assert.equal(
      pin.url,
      "https://github.com/anomalyco/blood/releases/download/v0.0.28/blood-0.0.28-" +
        target +
        ".tar.gz",
    );
    assert.equal(pin.bytes, size);
    assert.match(pin.sha256, /^[a-f0-9]{64}$/);
    hashes.add(pin.sha256);
  }
  assert.equal(hashes.size, 3);
  assert.equal(
    release("darwin", "arm64", "0.0.19").sha256,
    "7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128",
  );
  assert.throws(() => release("darwin", "arm64", "0.0.27"), /no pinned Blood/);
  assert.throws(() => release("darwin", "x64"), /no pinned Blood/);
  assert.throws(() => release("win32", "x64"), /supported host/);
});

test("compiler admission accepts the supported release banners only", () => {
  assert.equal(supportsCompiler("blood 0.0.19"), true);
  assert.equal(supportsCompiler("blood 0.0.20 (#46d1449e)"), true);
  assert.equal(supportsCompiler("blood 0.0.21"), true);
  assert.equal(
    supportsCompiler("blood 0.0.22 (#8172ba85, store vintage #97d9c993)"),
    true,
  );
  assert.equal(
    supportsCompiler("blood 0.0.25 (store vintage #e480e909)"),
    true,
  );
  assert.equal(
    supportsCompiler("blood 0.0.26 (#26b18274, store vintage #33f2e756)"),
    true,
  );
  assert.equal(
    supportsCompiler("blood 0.0.28 (#43475fb3, store vintage #b6a0044a)"),
    true,
  );
  assert.equal(supportsCompiler("blood 0.0.30 (#76630ce8)"), true);
  assert.equal(
    release("darwin", "arm64", "0.0.30").sha256,
    "302e8fa1c7cdf15822870f8c4577eb7fd1f4796f06beedba6f545f2ac55007ed",
  );
  assert.equal(
    release("linux", "arm64", "0.0.30").sha256,
    "db755c912a1de54152ba1cb7bebcc0cf7266356416df4f29e650df3bae96a387",
  );
  assert.equal(
    release("linux", "x64", "0.0.30").sha256,
    "634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab",
  );
  for (const banner of [
    "blood 0.0.30-rc.1",
    "blood 0.0.300",
    "blood 0.0.28-rc.1",
    "blood 0.0.280",
    "blood 0.0.25-rc.1",
    "blood 0.0.250",
    "blood 0.0.26-rc.1",
    "blood 0.0.260",
    "blood 0.0.27",
    "blood 0.0.18",
    "blood 0.0.200",
    "blood 0.0.23",
    "blood 0.0.22-rc.1",
    "blood 0.0.20-rc.1",
    "not blood 0.0.20",
  ])
    assert.equal(supportsCompiler(banner), false);
});
