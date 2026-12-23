import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { recording, load } from "../../cli/workspace.mjs";

test("a frozen recording can outlive the source, without making it executable", async (t) => {
  const { src, dir } = await fixture(t);
  const previous = load(dir);
  unlinkSync(src);
  unlinkSync(join(dir, "port.blood"));
  const history = recording(dir);
  assert.deepEqual(history.meta, previous.meta);
  assert.deepEqual(history.rows, previous.rows);
  assert(!("code" in history));
  assert.throws(() => load(dir), /ENOENT|changed/);
});

for (const file of [
  "record.json",
  "bridge.json",
  "baseline.json",
  "cases.json",
])
  test("historical replay checks " + file, async (t) => {
    const { dir } = await fixture(t);
    writeFileSync(join(dir, file), file === "cases.json" ? "[[81]]" : "{}");
    assert.throws(() => recording(dir), /changed|expected a Node bridge/);
  });
