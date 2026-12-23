import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { root } from "../../cli/system.mjs";
import { doctor } from "../../cli/doctor.mjs";

test("require only the chosen runtime and prove the native compiler, tests and runner actually work", () => {
  const report = doctor([], { build: true, language: "rust" });
  assert.equal(report.status, "OK", JSON.stringify(report.missing));
  assert.deepEqual(report.required, [
    "blood",
    "clang",
    "rustc",
    "native",
    "source",
  ]);
  assert.equal(report.checks.source.language, "rust");
  assert.equal(report.checks.source.matched, 3);
  assert.equal(report.checks.native.tests, 1);
  assert.equal(report.checks.native.matched, 2);
  assert.throws(() => doctor([], { language: "unknown" }), /choose a language/);
});

test("a Rust version banner without a working standard library does not pass the source probe", (t) => {
  const { base } = project(t);
  writeFileSync(
    join(base, "rustc"),
    "#!/bin/sh\nif [ \"$1\" = --version ]; then echo 'rustc 1.76.0'; else echo 'missing Rust sysroot' >&2;exit 1;fi\n",
    { mode: 0o755 },
  );
  const result = spawnSync(
    process.execPath,
    [
      join(root, "bin/blood-anything.mjs"),
      "doctor",
      "--build",
      "--language",
      "rust",
      "--json",
    ],
    { cwd: base, env: { ...process.env, PATH: base }, encoding: "utf8" },
  );
  assert.equal(result.status, 2);
  const doc = JSON.parse(result.stdout);
  assert.equal(doc.checks.rustc.ok, true);
  assert.equal(doc.checks.source.ok, false);
  assert.match(doc.checks.source.error, /missing Rust sysroot/);
  assert(doc.missing.includes("source"));
});

test("a plausible version banner cannot replace a working compiler", (t) => {
  const { base } = project(t);
  for (const [exe, name] of [
    ["blood", "blood 0.0.19"],
    ["clang", "clang version 18.0"],
  ]) {
    writeFileSync(
      join(base, exe),
      '#!/bin/sh\nif [ "$1" = --version ]; then echo \'' +
        name +
        "'; else exit 1; fi\n",
      { mode: 0o755 },
    );
  }
  const run = spawnSync(
    process.execPath,
    [
      join(root, "bin/blood-anything.mjs"),
      "doctor",
      "--build",
      "--language",
      "python",
      "--json",
    ],
    { cwd: base, env: { ...process.env, PATH: base }, encoding: "utf8" },
  );
  assert.equal(run.status, 2, run.stderr);
  const doc = JSON.parse(run.stdout);
  assert.deepEqual(doc.missing, ["python3", "native"]);
  assert.equal(doc.checks.native.ok, false);
  assert.match(doc.checks.native.remedy, /std-store/);
});
