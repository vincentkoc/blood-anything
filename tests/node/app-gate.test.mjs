import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { cpSync, writeFileSync, rmSync } from "node:fs";
import { root, readJson } from "../../cli/system.mjs";
import { app } from "../../cli/app/main.mjs";
import { project } from "./fixture.mjs";

test("CLI app gate rechecks original, saves exact package runner and supports offline replay", async (t) => {
  const { base, dir } = project(t);
  const src = join(base, "src");
  cpSync(join(root, "examples/app"), src, { recursive: true });
  const result = await app(["record", join(src, "cli.json"), dir]);
  assert.equal(result.cases, 5);
  const pass = await app(["gate", dir], { package: join(src, "blood") });
  assert.equal(pass.matched, 5);
  assert.equal(pass.status, "PASS");
  const binary = join(dir, ".blood", "app"),
    file = join(dir, "app-gate.json");
  rmSync(join(src, "greeter.py"));
  const replay = await app(["replay", dir], { binary });
  assert.equal(replay.binary_sha256, pass.binary_sha256);
  assert.equal(replay.original_rechecked, false);
  assert.equal(readJson(file).gate_id, pass.gate_id);
  await assert.rejects(app(["gate", dir], { binary }), /source changed/);
  assert.equal(readJson(file).status, "ERROR");
});
test("failing CLI comparisons never grant package approval", async (t) => {
  const { base, dir } = project(t);
  const src = join(root, "examples/app");
  await app(["record", join(src, "cli.json"), dir]);
  const wrong = join(base, "wrong");
  writeFileSync(wrong, '#!/bin/sh\nprintf "oops"\n', { mode: 0o700 });
  const report = await app(["gate", dir], { binary: wrong });
  assert.equal(report.status, "FAIL");
  assert.equal(report.first_mismatch.field, "stdout");
  assert.equal(report.first_mismatch.offset, 0);
  await assert.rejects(
    app(["gate", dir], { binary: wrong, package: src }),
    /exactly one/,
  );
});
