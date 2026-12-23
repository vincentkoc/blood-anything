import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { approved, gate, sealedObservations } from "../../cli/gate.mjs";
import { recording } from "../../cli/workspace.mjs";
import { readJson, save } from "../../cli/system.mjs";

test("sample reuse preserves hashes without granting execution", async (t) => {
  const { src, dir } = await fixture(t);
  await gate(dir, { seed: 42, count: 5 });
  const { calls, expected } = approved(dir);
  unlinkSync(src);
  unlinkSync(join(dir, ".blood", "runner"));
  const pinned = recording(dir);
  const history = sealedObservations(pinned);
  assert.deepEqual(history.calls, calls);
  assert.deepEqual(history.expected, expected);
  assert.equal(history.path, undefined);
  assert.throws(() => approved(dir));
  for (const file of [
    ".blood/probes.json",
    ".blood/approval.json",
    "gate.json",
  ]) {
    const path = join(dir, file);
    const original = readFileSync(path),
      data = readJson(path);
    if (data.expected)
      data.expected[data.expected.length - 1] = !data.expected.at(-1);
    else data.gate_id = "other";
    save(path, data);
    assert.throws(() => sealedObservations(pinned), /changed/);
    writeFileSync(path, original);
  }
  save(join(dir, "baseline.json"), { ...pinned.baseline, min_count: 6 });
  assert.throws(() => sealedObservations(recording(dir)), /baseline_sha256/);
});
