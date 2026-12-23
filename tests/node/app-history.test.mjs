import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { unlinkSync } from "node:fs";
import { project } from "./fixture.mjs";
import { recordApp, appSample, loadApp } from "../../cli/app/record.mjs";
import { readJson, save } from "../../cli/system.mjs";
import { fileHash } from "../../cli/workspace.mjs";

test("reviewing recorded observations does not require the project, but execution still does", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "spec.json");
  save(file, {
    kind: "cli",
    command: [process.execPath, "-e", "console.log('ok')"],
    cases: [{}],
  });
  await recordApp(file, dir);
  unlinkSync(file);
  assert.equal(appSample(dir).expected[0].exit, 0);
  assert.throws(() => loadApp(dir), /ENOENT|manifest/);
  const path = join(dir, "app.json");
  const recorded = readJson(path);
  for (const row of [
    { exit: 0, stdout: "bad bytes", stderr: "" },
    { exit: "0", stdout: "", stderr: "" },
    { exit: 0, stderr: "" },
    { exit: 0, stdout: "", stderr: "", other: 42 },
  ]) {
    save(path, { ...recorded, expected: [row] });
    save(join(dir, "app-baseline.json"), {
      schema: 1,
      cases: 1,
      recording_sha256: fileHash(path),
    });
    assert.throws(() => appSample(dir), /observation|fields/);
  }
});
