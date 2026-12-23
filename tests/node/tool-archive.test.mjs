import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { digest } from "../../cli/system.mjs";
import { stageArchive } from "../../cli/toolchain/archive.mjs";
import { project } from "./fixture.mjs";

const bytes = Buffer.from("fixture bytes");
const pin = {
  bytes: bytes.length,
  sha256: digest(bytes),
  url: "https://example.invalid/compiler",
};

test("a streamed archive must exactly match the verified release", async (t) => {
  const { base } = project(t);
  const dest = join(base, "download");
  await stageArchive(pin, dest, undefined, async (url, { signal }) => {
    assert.equal(url, pin.url);
    assert.ok(signal instanceof AbortSignal);
    return { ok: true, body: [bytes.subarray(0, 3), bytes.subarray(3)] };
  });
  assert.deepEqual(readFileSync(dest), bytes);
  await assert.rejects(
    stageArchive(pin, dest, undefined, () => assert.fail()),
    /EEXIST/,
  );
  assert.deepEqual(readFileSync(dest), bytes);
});

test("truncated, oversized or substituted bytes and failed responses leave no usable file", async (t) => {
  const { base } = project(t);
  const dest = join(base, "copy");
  for (const [value, reason] of [
    [new Response("short"), /incomplete/],
    [new Response(Buffer.alloc(pin.bytes + 1)), /exceeds/],
    [new Response(Buffer.alloc(pin.bytes)), /checksum/],
    [new Response("no", { status: 404 }), /404/],
  ]) {
    await assert.rejects(
      stageArchive(pin, dest, undefined, async () => value),
      reason,
    );
    assert.equal(existsSync(dest), false);
  }
});

test("offline inputs use the same size and checksum without touching the network", async (t) => {
  const { base, src } = project(t);
  const dest = join(base, "copy"),
    link = join(base, "link");
  const offline = (path) =>
    stageArchive(pin, dest, path, () => assert.fail("unexpected fetch"));
  writeFileSync(src, Buffer.alloc(pin.bytes));
  await assert.rejects(offline(src), /checksum/);
  writeFileSync(src, bytes);
  symlinkSync(src, link);
  await assert.rejects(offline(link), /archive size/);
  await offline(src);
  writeFileSync(src, "changed");
  assert.deepEqual(readFileSync(dest), bytes);
});
