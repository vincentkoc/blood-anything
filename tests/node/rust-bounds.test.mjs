import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixture.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { probes } from "../../cli/probes.mjs";

test("Rust literals and range endpoints drive probes even when examples miss the match arm", async (t) => {
  const { src } = project(
    t,
    `pub fn fee(x:i32)->i32{match x { -900..=1_001 => 8_i32, 20_000i32 => 1, _ => 0 }}`,
    "fees.rs",
  );
  const plan = await inspectFile(src, "fee");
  assert.equal(plan.decision, "automatic");
  assert.deepEqual(plan.hints, [
    [0, -900],
    [0, 1001],
    [0, 20000],
  ]);
  const { calls, groups } = probes([[0]], { count: 20, seed: 19 }, plan.hints);
  const near = calls.slice(groups.recorded + groups.fresh);
  for (const number of [
    -901, -900, -899, 1000, 1001, 1002, 19999, 20000, 20001,
  ])
    assert.ok(near.some(([n]) => number === n));
});

test("Rust string match literals become boundary prompts", async (t) => {
  const { src } = project(
    t,
    'pub fn tier(s:&str)->bool{match s {"gold" | "🙂" => true, _ => false}}',
    "tier.rs",
  );
  const plan = await inspectFile(src, "tier");
  for (const x of ["gold", "gol", "🙂"])
    assert.ok(plan.hints.some(([i, v]) => i === 0 && v === x));
});
