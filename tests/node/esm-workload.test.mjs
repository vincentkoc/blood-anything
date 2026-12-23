import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { workload } from "../../cli/observe.mjs";

test("capture direct imports, aliases, re-exports and dynamic ESM calls in order", (t) => {
  const { base, src } = project(
    t,
    "export const fee=(s:string)=>s.length; export default 5;",
    "name #1.mts",
  );
  const script = join(base, "exercise.mjs");
  writeFileSync(
    join(base, "barrel.mjs"),
    'export {fee as size} from "./name%20%231.mts";',
  );
  writeFileSync(
    script,
    `import assert from "node:assert/strict";
 import def,{fee as counted} from "./name%20%231.mts";
 import {size} from "./barrel.mjs";
 assert.equal(def,5); assert.equal(counted("a🙂"),3);
 assert.equal(size(""),0); (await import("./name%20%231.mts")).fee("a🙂");`,
  );
  const data = workload(script, src, "fee");
  assert.deepEqual(data.rows, [["a🙂"], [""], ["a🙂"]]);
  assert.deepEqual(data.expected, [3, 0, 3]);
});

test("a caught error, exit zero, no calls or failed assertions cannot publish a partial trace", (t) => {
  const { base, src } = project(
    t,
    'export function f(x){if(x<0)throw Error("negative");return x}; export function g(n){return n}',
    "foo.mjs",
  );
  const script = join(base, "exercise.mts");
  for (const [body, expected] of [
    ["f(1);try{f(-1)}catch{}", "thrown call"],
    ["f(1);process.exit(0)", "complete trace"],
    ["g(1)", "complete calls"],
    ['f(1);throw Error("no")', "exited"],
    ["f(-0)", "scalar"],
    ["f(1);f(true)", "expected i64"],
  ]) {
    writeFileSync(script, 'import {f,g} from "./foo.mjs";' + body);
    assert.throws(() => workload(script, src, "f"), new RegExp(expected));
  }
});
