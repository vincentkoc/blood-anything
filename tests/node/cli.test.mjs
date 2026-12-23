import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { join } from "node:path";
import { root, scratch, version } from "../../cli/system.mjs";

function invoke(args, env = process.env) {
  return scratch((cwd) =>
    spawnSync(
      process.execPath,
      [join(root, "bin/blood-anything.mjs"), ...args],
      { encoding: "utf8", cwd, env, timeout: 30000 },
    ),
  );
}

test("version and help need no installed source or build tools", () => {
  assert.equal(invoke(["--version"], { PATH: "" }).stdout.trim(), version);
  assert.match(invoke(["help", "doctor"]).stdout, /Clang/);
  assert.equal(invoke([]).status, 0);
});

test("doctor distinguishes native dependencies from optional runtimes", () => {
  const result = invoke(["doctor", "--json"], { PATH: "" });
  assert.equal(result.status, 2);
  const doc = JSON.parse(result.stdout);
  assert.deepEqual(doc.missing, ["blood", "clang"]);
  assert.equal(doc.checks.node.ok, true);
  assert.equal(doc.checks.python3.ok, false);
  assert.equal(doc.runtimes.rust, "rustc");
  assert.equal(doc.checks.rustc.ok, false);
  assert.match(doc.checks.rustc.remedy, /rustc 1\.63/);
  assert.ok(doc.checks.blood.remedy.includes("0.0.19"));
});

test("unknown commands and flags fail with a structured message", () => {
  for (const args of [
    ["toString"],
    ["doctor", "--fake"],
    ["doctor", "extra"],
  ]) {
    const r = invoke([...args, "--json"]);
    assert.equal(r.status, 2);
    assert.equal(JSON.parse(r.stdout).status, "ERROR");
  }
});
