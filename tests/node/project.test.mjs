import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "../../cli/project.mjs";
import { project as fixture } from "./fixture.mjs";

test("dependency planning is static and accounts for incomplete and generated sources", async (t) => {
  const { base } = fixture(
    t,
    "import './a.mts'; import library from 'unknown'; throw Error('do not load'); export const fee=(n:number):number=>n;",
  );
  const add = (f, s) => writeFileSync(join(base, f), s);
  add(
    "a.mts",
    "import './b.mts'; import './leaf.mts'; export const a=(x:number):number=>x;",
  );
  add("b.mts", "import './a.mts'; import('./generated.mts');");
  add("leaf.mts", "import 'node:fs';export const leaf=(x:number):number=>x;");
  add("bad.py", "def bad(");
  add(
    "generated.mts",
    "// @generated\nexport const ignored=(n:number):number=>n;",
  );
  const result = await project([base]);
  assert.deepEqual(
    result.entries.map((x) => [x.name, x.wave]),
    [
      ["leaf", 1],
      ["a", 2],
      ["fee", 3],
    ],
  );
  assert.deepEqual(result.steps[1].files, ["a.mts", "b.mts"]);
  assert.equal(result.steps[1].cycle, true);
  assert.deepEqual(
    result.unresolved.map((x) => x.path),
    ["b.mts", "source.mts"],
  );
  assert.deepEqual(
    result.skipped.map((s) => s.path),
    ["bad.py"],
  );
  assert.equal(
    result.sources.find((f) => f.path === "generated.mts").generated,
    true,
  );
  assert.equal(existsSync(join(base, ".ports")), false);
});
