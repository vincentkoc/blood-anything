import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { rmSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { bundle } from "../../cli/deliver.mjs";

test("openSession serves repeated calls over one persistent Blood worker", async (t) => {
  const { base, dir, src } = await fixture(t);
  const pass = await gate(dir, { seed: 41, count: 4 });
  assert.equal(pass.status, "PASS");
  const out = join(base, "release");
  bundle(dir, out);
  rmSync(src);
  rmSync(dir, { recursive: true });
  const api = await import(pathToFileURL(join(out, "index.mjs")));
  const session = api.openSession();
  try {
    const results = [];
    for (const n of [-5, 0, 1, 10, -1]) {
      results.push(await session.call(n));
    }
    assert.deepEqual(results, [false, true, true, true, false]);
    const batched = await session.batch([[-2], [2], [0]]);
    assert.deepEqual(batched, [false, true, true]);
  } finally {
    await session.close();
  }
  await assert.rejects(() => session.call(1), /closed/);
});
