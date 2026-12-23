import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, symlinkSync } from "node:fs";
import { readJson, save } from "../../cli/system.mjs";
import { render } from "../../cli/main.mjs";
import { brief, status } from "../../cli/status.mjs";
import { gate } from "../../cli/gate.mjs";
import { locked, prepare, record } from "../../cli/workspace.mjs";
import { project } from "./fixture.mjs";

test("brief reports an exact retry, an approved gate, a stale edit and a blocked source", async (t) => {
  const { base, src, dir } = project(t);
  assert.equal(status(base).status, "FAIL");
  await prepare([src, "fee", dir]);
  assert.equal(status(base).status, "FAIL");
  assert.equal(brief(dir).stage, "bridged");
  await record(dir);
  assert.equal(brief(dir).stage, "implement");
  await locked(dir, async () => assert.equal(brief(dir).stage, "busy"));
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x: i64) -> bool { x > 0 }",
  );
  await gate(dir, { seed: 17, count: 4 });
  assert.deepEqual(brief(dir).next, [
    "blood-anything",
    "gate",
    dir,
    "--seed",
    "17",
    "--count",
    "4",
    "--json",
  ]);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x: i64) -> bool { x >= 0 }",
  );
  await gate(dir, { seed: 17, count: 4 });
  symlinkSync(dir, join(base, "linked"));
  assert.deepEqual(status(base).counts, { passed: 1 });
  assert.equal(status(base).status, "OK");
  assert.equal(status(dir).units[0].stage, "passed");
  writeFileSync(join(dir, "port.blood"), "// changed");
  assert.equal(brief(dir).stage, "stale");
  writeFileSync(src, "throw new Error('must not run');");
  assert.equal(brief(dir).stage, "blocked");
  assert.equal(brief(dir).next, null);
});

test("damaged bounds block a bridge before rendering or suggesting a recording", async (t) => {
  const { base, src, dir } = project(t);
  await prepare([src, "fee", dir], { "int-range": "-1..1" });
  const file = join(dir, "bridge.json"),
    valid = readJson(file);
  for (const bounds of [[1, -1], [1], ["0", 2], false]) {
    save(file, { ...valid, int_range: bounds });
    const item = brief(dir);
    assert.equal(item.stage, "blocked");
    assert.equal(item.next, null);
    assert.match(render(item), /inclusive signed 32-bit integer range/);
    const report = status(base);
    assert.equal(report.status, "FAIL");
    assert.equal(report.counts.blocked, 1);
    assert.match(render(report), /^blocked/);
    await assert.rejects(record(dir), /inclusive signed 32-bit integer range/);
  }
});
