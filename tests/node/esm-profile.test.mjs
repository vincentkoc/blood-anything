import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, readFileSync } from "node:fs";
import { profile } from "../../cli/profile.mjs";
import { project } from "./fixture.mjs";

test("worth-it joins a JS workload to real named JS and TypeScript exports without loading unrelated files", async (t) => {
  const { src, base } = project(
    t,
    "export const hot=(v:number):number=>v+1; export function idle(n:number){return n}",
    "subject.mts",
  );
  const runner = join(base, "run.mjs");
  writeFileSync(
    join(base, "other.mjs"),
    'throw Error("should not load");export const hot=x=>x;',
  );
  writeFileSync(
    join(base, "outer.mjs"),
    'import {hot} from "./subject.mts";export default true;export function run(n){return hot(n)+hot(n)}',
  );
  writeFileSync(
    runner,
    'import okay,{run} from "./outer.mjs";import {hot} from "./subject.mts"; if(!okay||run(4)!==10||hot(2)!==3)throw Error("wrong export");',
  );
  const bytes = readFileSync(src);
  const data = await profile([base, runner]);
  assert.deepEqual(
    data.functions.map((f) => [f.path, f.name, f.calls]).sort(),
    [
      ["outer.mjs", "run", 1],
      ["subject.mts", "hot", 3],
    ],
  );
  assert.equal(data.runtime, "node");
  assert.ok(data.workload_seconds > 0);
  assert.ok(
    data.functions.every(
      (f) => f.inclusive_seconds >= 0 && f.share >= 0 && f.share <= 1,
    ),
  );
  const filtered = await profile([base, runner], { "min-calls": 2 });
  assert.equal(filtered.functions[0].name, "hot");
  assert.equal(filtered.functions.length, 1);
  assert.deepEqual(readFileSync(src), bytes);
});

test("a failed script or a premature exit never becomes a profile", async (t) => {
  const { base } = project(t);
  const script = join(base, "test.mjs");
  writeFileSync(script, "process.exit(0)");
  await assert.rejects(profile([base, script]), /complete trace/);
  writeFileSync(script, 'throw Error("stopped")');
  await assert.rejects(profile([base, script]), /exited/);
});
