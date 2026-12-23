import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { run, root, readJson } from "../../cli/system.mjs";
import { project } from "../../cli/project.mjs";
import { readManifest } from "../../cli/manifest.mjs";

test("shop example combines two languages and observes real CLI behavior at UTF-16 boundaries", async () => {
  const dir = join(root, "examples/shop");
  const plan = await project([dir]);
  assert.deepEqual(plan.steps.at(-1).dependencies, [
    "benefits.mts",
    "fees.mjs",
  ]);
  assert.deepEqual(
    (await readManifest(join(dir, "manifest.json"))).units.map(
      (u) => u.language,
    ),
    ["typescript", "javascript"],
  );
  const spec = readJson(join(dir, "commands.json"));
  const actual = spec.cases.map((c) =>
    run(process.execPath, ["entry.mjs", ...c.args], { cwd: dir }).toString(),
  );
  assert.deepEqual(
    actual,
    [795, 0, 0, 795, 795, 0, 795, 0].map((n) => n + "\n"),
  );
});
