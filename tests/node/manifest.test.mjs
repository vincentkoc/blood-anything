import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { readManifest, preview } from "../../cli/manifest.mjs";
import { save } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("the whole explicit manifest is checked relative to its location without imports", async (t) => {
  const { base } = project(
    t,
    "throw Error('never execute'); export const fee=(n:number):number=>n;",
  );
  const path = join(base, "units.json"),
    item = {
      source: "source.mts",
      function: "fee",
      id: "fee",
      seed: 0,
      count: 4,
      int_range: [0, 7],
    };
  const check = (units) => {
    save(path, { schema: 1, units });
    return readManifest(path);
  };
  const manifest = await check([item]);
  assert.equal(manifest.units[0].flags.seed, 0);
  assert.equal(manifest.units[0].flags["int-range"], "0..7");
  assert.equal(preview(manifest).units[0].decision, "automatic");
  assert.ok(!JSON.stringify(preview(manifest)).includes(base));
  await assert.rejects(check([item, item]), /duplicate/);
  await assert.rejects(check([]), /256 units/);
  for (const bad of [
    { key: "x" },
    { id: "../escape" },
    { seed: "0" },
    { count: 0 },
    { int_range: null },
    { int_range: [2, 1] },
    { source: join(base, "source.mts") },
    { function: "missing" },
  ])
    await assert.rejects(check([{ ...item, ...bad }]));
  writeFileSync(join(base, "bad.json"), "[[8]]");
  await assert.rejects(check([{ ...item, cases: "bad.json" }]), /range/);
});
