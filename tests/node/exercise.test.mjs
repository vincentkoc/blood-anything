import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { render } from "../../cli/main.mjs";
import { exercise } from "../../cli/agent/exercises.mjs";
import { brief } from "../../cli/status.mjs";
import { readJson } from "../../cli/system.mjs";

test("each skill task installs a local copy and refuses to replace a project", async (t) => {
  const { base } = project(t);
  const result = await exercise(["list"]);
  assert.match(render(result), /repair  Repair/);
  assert.deepEqual(
    result.tasks.map((x) => x.id),
    ["unicode", "repair", "inventory", "rust"],
  );
  for (const { id } of result.tasks) {
    const dest = join(base, id);
    const ready = await exercise(["start", id, dest]);
    assert.equal(ready.status, "READY");
    assert.match(render(ready), /Use \$blood-anything/);
    assert.equal(readFileSync(join(dest, "TASK.md"), "utf8"), ready.task);
    assert.ok(existsSync(join(dest, ".agents/skills/blood-anything/SKILL.md")));
    assert.ok(readJson(join(dest, "cases.json")).length > 0);
    if (id === "repair") {
      const work = join(dest, "port");
      assert.equal(brief(work).stage, "repair");
      assert.deepEqual(readJson(join(work, "gate.json")).first_mismatch.args, [
        5000,
        false,
      ]);
    } else assert.ok(!existsSync(join(dest, "port")));
    await assert.rejects(exercise(["start", id, dest]), /already exists/);
  }
  await assert.rejects(
    exercise(["start", "constructor", join(base, "bad")]),
    /unknown exercise/,
  );
  await assert.rejects(exercise(["start", "rust"]), /exercise start/);
});
