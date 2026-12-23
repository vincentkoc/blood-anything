import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { gate } from "../../cli/gate.mjs";
import { canary, perturb } from "../../cli/canary.mjs";
import { scalar, maximum, minimum } from "../../cli/contract.mjs";
import { fixture } from "./fixture.mjs";

test("every supported outcome can be changed without changing its type", () => {
  for (const v of ["", "x", "猫", false, true, maximum, minimum, -1, 0, 42]) {
    assert.notEqual(perturb(v), v);
    assert.equal(scalar(perturb(v)), scalar(v));
  }
});
test("all three input groups reject altered answers and leave the originals intact", async (t) => {
  const { dir } = await fixture(t);
  const receipt = await gate(dir, { seed: 27, count: 3 });
  const snapshot = () =>
    ["record.json", "baseline.json", "gate.json", ".blood/probes.json"].map(
      (name) => readFileSync(join(dir, name)),
    );
  const before = snapshot(),
    report = canary([dir]);
  assert.equal(report.status, "PASS");
  assert.equal(report.control_matches, receipt.total);
  assert.equal(report.rejected, receipt.total);
  assert.equal(report.false_matches, 0);
  assert.deepEqual(snapshot(), before);
});
