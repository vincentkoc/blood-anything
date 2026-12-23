import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { bench } from "../../cli/bench.mjs";
import { canary } from "../../cli/canary.mjs";
import { mutate } from "../../cli/mutation.mjs";
import { render } from "../../cli/main.mjs";

test("benchmarks and negative controls disclose the approved domain", async (t) => {
  const { dir } = await fixture(t, undefined, { "int-range": "-2..2" });
  await gate(dir, { seed: 11 });
  const reports = [
    await bench(dir, { rounds: 1 }),
    await bench(dir, { rounds: 1, "batch-sizes": "1,2" }),
    canary([dir]),
    mutate([dir], { limit: 1 }),
  ];
  for (const report of reports) {
    assert.deepEqual(report.int_range, [-2, 2]);
    assert.match(render(report).split("\n")[0], /\[integer inputs -2\.\.2\]/);
  }
});
