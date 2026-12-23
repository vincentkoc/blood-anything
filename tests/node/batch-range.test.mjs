import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { save } from "../../cli/system.mjs";
import { batch } from "../../cli/batch.mjs";
import { render } from "../../cli/main.mjs";
import { brief, status } from "../../cli/status.mjs";

test("the interval follows the unit through planning, conversion, review and reuse", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "manifest.json");
  const unit = {
    id: "test",
    source: "source.mts",
    function: "fee",
    int_range: [-1, 1],
    seed: 4,
  };
  save(file, { schema: 1, units: [unit] });
  const args = [file, dir];
  const preview = await batch(args, { "dry-run": true });
  const converted = await batch(args);
  assert.equal(converted.status, "PASS");
  const reused = await batch(args, { resume: true });
  assert.equal(reused.units[0].action, "reused");
  for (const result of [preview, converted, reused, status(dir)]) {
    assert.deepEqual(result.units[0].int_range, unit.int_range);
    assert.match(render(result), /\[integer inputs -1\.\.1\]/);
  }
  const item = join(dir, "test");
  assert.match(render(brief(item)), /^passed .*\[integer inputs -1\.\.1\]/);
  assert.match(
    readFileSync(join(item, "PORT.md"), "utf8"),
    /inclusive range -1\.\.1/,
  );
});
