import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { demo, renderDemo } from "../../cli/demo.mjs";
import { call } from "../../cli/deliver.mjs";

test("packaged projects never import a source path or combine conflicting language flags", async (t) => {
  const { dir } = project(t);
  for (const example of ["../shop", "toString", "constructor", "missing", ""])
    await assert.rejects(demo([dir], { example }), /choose/);
  await assert.rejects(
    demo([dir], { example: "inventory", language: "go" }),
    /language/,
  );
  assert(!existsSync(dir));
  const prepared = await demo([dir], {
    example: "inventory",
    "prepare-only": true,
  });
  assert(!existsSync(join(dir, "work")));
  assert.equal(prepared.status, "PREPARED");
  assert.match(readFileSync(join(dir, "README.md"), "utf8"), /quota/);
  await assert.rejects(demo([dir], { example: "inventory" }), /already exists/);
});
test("the installed Rust project cross-checks availability and reasons on identical inputs", async (t) => {
  const { dir } = project(t);
  const result = await demo([dir], { example: "inventory" });
  assert.equal(result.status, "PASS");
  assert.equal(result.units, 3);
  assert.equal(result.shared_calls, 108);
  assert.equal(result.consumer_matches, 108);
  assert.match(renderDemo(result), /three functions/);
  assert.deepEqual(
    call(join(dir, "work", "reserve"), [
      [-1, 0, false],
      [20, 11, false],
      [20, 11, true],
    ]),
    [{ err: "missing stock" }, { err: "quota" }, { ok: 9 }],
  );
});
