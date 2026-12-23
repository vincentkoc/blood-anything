import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { recordApp, loadApp, checkOriginal } from "../../cli/app/record.mjs";
import { save } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("application recording anchors dependencies and detects edited answers, even with a saved manifest", async (t) => {
  const { base, dir, src } = project(
    t,
    "import {price} from './fee.mts'; console.log(price);",
  );
  const helper = join(base, "fee.mts");
  writeFileSync(helper, "export const price=4");
  const file = join(base, "cases.json");
  save(file, {
    kind: "cli",
    command: [process.execPath, "source.mts"],
    cases: [{}],
  });
  const result = await recordApp(file, dir);
  assert.equal(result.tracked_sources, 1);
  await checkOriginal(loadApp(dir));
  writeFileSync(helper, "export const price=4; // changed");
  await assert.rejects(checkOriginal(loadApp(dir)), /source changed/);
  rmSync(src);
  assert.equal(loadApp(dir).expected.length, 1);
  save(join(dir, "app.json"), {});
  assert.throws(() => loadApp(dir), /recording changed/);
});
test("a silent zero-exit app supplies no evidence", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "cases.json");
  save(file, {
    kind: "cli",
    command: [process.execPath, "-e", ""],
    cases: [{}],
  });
  await assert.rejects(recordApp(file, dir), /observable output/);
  assert.equal(existsSync(dir), false);
});
