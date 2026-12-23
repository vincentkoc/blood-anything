import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { profile } from "../../cli/profile.mjs";
import { render } from "../../cli/main.mjs";
import { project } from "./fixture.mjs";

test("workload ranking reports truncation and suggests static review, never execution", async (t) => {
  const { base } = project(
    t,
    "export const a=n=>n;export const b=n=>n+1",
    "subject.mjs",
  );
  const script = join(base, "run.mjs");
  writeFileSync(script, 'import {a,b} from "./subject.mjs";a(b(2))');
  const report = await profile([base, script], { limit: 1 });
  assert.equal(report.functions.length, 1);
  assert.equal(report.omitted, 1);
  assert.deepEqual(report.review, [
    "blood-anything",
    "plan",
    join(base, "subject.mjs"),
    "--function",
    report.functions[0].name,
    "--json",
  ]);
  const summary = render(report);
  assert.match(summary, /1 omitted/);
  assert.match(summary, /No native speedup/);
  assert.match(summary, /blood-anything plan/);
  await assert.rejects(profile([base, script], { limit: 0 }), /limit/);
});
