import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { next } from "../../cli/next.mjs";
import { prepare } from "../../cli/workspace.mjs";

test("next recommends a leaf first and resumes a real workspace without running it", async (t) => {
  const { base, dir } = project(
    t,
    "import './leaf.mts'; export const f=(n:number):boolean=>n>0;",
  );
  const file = join(base, "leaf.mts");
  writeFileSync(
    file,
    "throw Error('must not execute'); export function fee(n:number):number{return n}",
  );
  const initial = (await next([base])).recommendation;
  assert.equal(initial.path, "leaf.mts");
  assert.equal(initial.argv[1], "plan");
  await prepare([file, "fee", dir]);
  const existing = (await next([base], { workspaces: base })).recommendation;
  assert.equal(existing.action, "resume");
  assert.equal(existing.argv[1], "record");
  assert.equal(existsSync(join(dir, "record.json")), false);
  const empty = join(base, "none");
  mkdirSync(empty);
  assert.equal((await next([empty])).recommendation.action, "inspect");
  writeFileSync(join(empty, "index.mts"), "export * from './missing.mts'");
  assert.equal((await next([empty])).recommendation.path, "index.mts");
});
