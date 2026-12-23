import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { minimize, shrink } from "../../cli/shrink.mjs";
import { prepare, record } from "../../cli/workspace.mjs";
import { gate } from "../../cli/gate.mjs";
import { project } from "./fixture.mjs";
import { save } from "../../cli/system.mjs";

test("shrink respects bounds and string scalar boundaries and preserves boolean mismatch direction", () => {
  const first = {
    args: [-900, "prefix🙂abc", true],
    expected: true,
    actual: false,
  };
  const result = minimize(first, [-1000, -17], 900, (rows) => {
    for (const [n, s] of rows)
      assert.ok(n >= -1000 && n <= -17 && s.isWellFormed());
    const expected = rows.map(([n, s]) => n <= -30 && s.includes("🙂"));
    return { expected, actual: expected.map((x) => !x) };
  });
  assert.deepEqual(result.best.args, [-30, "🙂", false]);
  assert.ok(result.trials <= 900);
});
test("native reduction reproduces the smallest boundary and leaves every saved receipt intact", async (t) => {
  const { base, src, dir } = project(
    t,
    "export const fee=(n:number):boolean=>n>=37;",
  );
  const file = join(base, "rows.json");
  save(file, [[429]]);
  await prepare([src, "fee", dir], { cases: file });
  await record(dir);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(n: i64) -> bool { n < -1000 }",
  );
  const report = await gate(dir, { seed: 1, count: 3 });
  assert.deepEqual(report.first_mismatch.args, [429]);
  const receipt = join(dir, "gate.json"),
    bytes = readFileSync(receipt);
  const result = await shrink([dir]);
  assert.deepEqual(result.best.args, [37]);
  assert.deepEqual(readFileSync(receipt), bytes);
  writeFileSync(join(dir, "port.blood"), "// changed");
  await assert.rejects(shrink([dir]), /changed/);
});
