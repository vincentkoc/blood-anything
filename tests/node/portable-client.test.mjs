import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import {
  readFileSync,
  renameSync,
  writeFileSync,
  existsSync,
  symlinkSync,
  unlinkSync,
  chmodSync,
} from "node:fs";
import { fixture, project } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { bundle } from "../../cli/deliver.mjs";
import { convert } from "../../cli/convert.mjs";
import { contract } from "../../cli/portable.mjs";
import { root } from "../../cli/system.mjs";

test("a client replay requires a gate and checks the exact independently exported files", async (t) => {
  const { base, dir, src } = await fixture(t);
  const capture = join(base, "original.json");
  const before = await contract(["save", dir, capture]);
  const out = join(base, "release");
  await assert.rejects(
    contract(["client", capture, out], { sha256: before.sha256 }),
    /passing gate/,
  );
  const result = await gate(dir, { seed: 27, count: 10 });
  const file = join(base, "approved.json");
  const saved = await contract(["save", dir, file]);
  bundle(dir, out);
  renameSync(src, src + ".moved");
  renameSync(dir, dir + ".gone");
  const replay = () =>
    contract(["client", file, out], { sha256: saved.sha256 });
  const pass = await replay();
  assert.equal(pass.status, "PASS");
  assert.equal(pass.approval, false);
  assert.equal(pass.matched, result.total);
  assert.equal(pass.candidate, "client");
  for (const name of ["contract.json", "runner", "index.mjs"]) {
    const path = join(out, name);
    const bytes = readFileSync(path);
    writeFileSync(path, "edited");
    await assert.rejects(replay(), /export changed/);
    writeFileSync(path, bytes);
  }
  const runner = join(out, "runner");
  chmodSync(runner, 0o600);
  await assert.rejects(replay(), /execution permission/);
  chmodSync(runner, 0o700);
  renameSync(runner, runner + ".moved");
  symlinkSync(runner + ".moved", runner);
  await assert.rejects(replay(), /regular bundle file/);
  unlinkSync(runner);
  assert(!existsSync(dir));
});

test("tagged client replay also pins the outcome decoder", async (t) => {
  const { base, dir } = project(t);
  const sample = (file) => join(root, "examples/rust/returns", file);
  await convert([sample("postage.rs"), "postage", dir], {
    cases: sample("cases.json"),
    seed: 88,
    count: 11,
  });
  const file = join(base, "sample.json"),
    out = join(base, "dist");
  const { sha256 } = await contract(["save", dir, file]);
  bundle(dir, out);
  const replay = () => contract(["client", file, out], { sha256 });
  const actual = await replay();
  assert.equal(actual.matched, 29);
  assert.equal(actual.status, "PASS");
  writeFileSync(join(out, "outcomes.mjs"), "export const outcome=null;");
  await assert.rejects(replay(), /export changed/);
});
