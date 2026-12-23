import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { digest, run } from "../../cli/system.mjs";
import { toolchain, provision } from "../../cli/toolchain/install.mjs";
import { release } from "../../cli/toolchain/release.mjs";
import { render } from "../../cli/main.mjs";

test("fetch publishes the exact bytes and leaves a concurrent destination alone", async (t) => {
  const { base } = project(t);
  const data = Buffer.from("small pinned fixture");
  const pin = {
    ...release("linux", "arm64"),
    bytes: data.length,
    sha256: digest(data),
  };
  const file = join(base, "release.tar.gz");
  const other = join(base, "concurrent");
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(data),
  );
  const report = await provision("fetch", file, undefined, pin);
  assert.equal(report.status, "DOWNLOADED");
  assert.deepEqual(readFileSync(file), data);
  mock.mock.mockImplementation(async () => {
    writeFileSync(other, "keep");
    return new Response(data);
  });
  await assert.rejects(provision("fetch", other, undefined, pin), /EEXIST/);
  assert.equal(readFileSync(other, "utf8"), "keep");
  assert.ok(!readdirSync(base).some((x) => x.startsWith(".blood-install-")));
});

function archive(t, { store = true, banner = "blood 0.0.19" } = {}) {
  const { base, dir } = project(t);
  const staged = join(base, "fixture"),
    file = join(base, "source.tgz");
  mkdirSync(staged);
  writeFileSync(join(staged, "blood"), "#!/bin/sh\necho '" + banner + "'\n", {
    mode: 0o755,
  });
  if (store) {
    mkdirSync(join(staged, "std-store"));
    writeFileSync(join(staged, "std-store/sysroot.k2"), "fixture");
  }
  run("tar", ["-czf", file, "."], { cwd: staged });
  const bytes = readFileSync(file);
  const pin = {
    ...release("linux", "x64"),
    bytes: bytes.length,
    sha256: digest(bytes),
  };
  return { base, dir, file, pin };
}
test("installer publishes a complete directory only after verifying the pinned bytes and compiler", async (t) => {
  const { dir, file, pin, base } = archive(t);
  const target = dir + " with 'space";
  const result = await provision("install", target, file, pin);
  assert.equal(result.status, "INSTALLED");
  assert.ok(existsSync(join(target, "std-store/sysroot.k2")));
  assert.match(render(result), /export PATH='/);
  assert.match(render(result), /'\\''space'/);
  assert.equal(
    readdirSync(base).filter((x) => x.startsWith(".blood-install-")).length,
    0,
  );
  await assert.rejects(
    provision("install", target, file, pin),
    /already exists/,
  );
  symlinkSync("missing", dir);
  await assert.rejects(provision("install", dir, file, pin), /already exists/);
});

test("incomplete archives, a changed checksum or a wrong version cannot be installed", async (t) => {
  for (const [args, reason] of [
    [{ store: false }, /missing/],
    [{ banner: "blood 0.0.18" }, /unexpected compiler/],
    [{}, /checksum/],
  ]) {
    const { base, dir, file, pin } = archive(t, args);
    if (!Object.keys(args).length) pin.sha256 = "0".repeat(64);
    await assert.rejects(provision("install", dir, file, pin), reason);
    assert.ok(!existsSync(dir));
    assert.ok(!readdirSync(base).some((x) => x.startsWith(".blood-install-")));
  }
});

test("info performs no installation and malformed requests fail before any fetch", async () => {
  const info = await toolchain([]);
  assert.deepEqual(info, { status: "OK", ...release() });
  for (const args of [
    ["install"],
    ["fetch"],
    ["info", "output"],
    ["remove", "old"],
  ])
    await assert.rejects(toolchain(args));
  await assert.rejects(
    toolchain(["fetch", "file"], { archive: "other" }),
    /only for install/,
  );
});
