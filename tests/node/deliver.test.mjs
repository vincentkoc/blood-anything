import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import {
  readdirSync,
  writeFileSync,
  rmSync,
  chmodSync,
  existsSync,
} from "node:fs";
import { bundle, call } from "../../cli/deliver.mjs";
import { gate } from "../../cli/gate.mjs";
import { fixture } from "./fixture.mjs";

test("host bundle works offline and only includes a binding, executable and wire contract", async (t) => {
  const { base, dir, src } = await fixture(t, undefined, {
    "int-range": "-3..4",
  });
  const out = join(base, "output");
  assert.throws(() => bundle(dir, out));
  await gate(dir, { seed: 17, count: 5 });
  assert.deepEqual(call(dir, [[-1], [3]]), [false, true]);
  assert.throws(() => call(dir, [[5]]), /outside/);
  const runner = join(dir, ".blood", "runner");
  chmodSync(runner, 0o600);
  assert.throws(() => bundle(dir, out), /execution permission/);
  assert.throws(() => call(dir, [[4]]), /execution permission/);
  assert(!existsSync(out));
  chmodSync(runner, 0o700);
  const receipt = bundle(dir, out);
  assert.equal(receipt.arch, process.arch);
  assert.deepEqual(readdirSync(out).sort(), [
    "contract.json",
    "index.mjs",
    "runner",
  ]);
  assert.throws(() => bundle(dir, out), /already exists/);
  writeFileSync(join(dir, "port.blood"), "// changed");
  assert.throws(() => call(dir, [[4]]), /changed since/);
  assert.throws(() => bundle(dir, join(base, "stale")), /changed since/);
  rmSync(src);
  rmSync(dir, { recursive: true });
  const { port, batch } = await import(pathToFileURL(join(out, "index.mjs")));
  assert.equal(port(4), true);
  assert.deepEqual(batch([[-1], [3]]), [false, true]);
  assert.throws(() => port(5), /contract/);
  assert.throws(() => port(false), /contract/);
  writeFileSync(join(out, "runner"), "bad");
  assert.throws(() => port(1), /changed/);
});
