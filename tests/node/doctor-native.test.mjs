import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { root } from "../../cli/system.mjs";
import { doctor } from "../../cli/doctor.mjs";

test("doctor and convert distinguish an unsupported compiler from a missing one", (t) => {
  const { base, src, dir } = project(t);
  for (const [name, banner] of [
    ["blood", "blood 0.0.23"],
    ["clang", "clang version 18.0"],
  ]) {
    writeFileSync(join(base, name), `#!/bin/sh\necho '${banner}'\n`, {
      mode: 0o755,
    });
  }
  function rejected(...args) {
    const result = spawnSync(
      process.execPath,
      [join(root, "bin/blood-anything.mjs"), ...args],
      { cwd: base, env: { ...process.env, PATH: base }, encoding: "utf8" },
    );
    assert.equal(result.status, 2, result.stderr);
    return result.stdout;
  }
  const args = ["doctor", "--build", "--language", "typescript"];
  const doc = JSON.parse(rejected(...args, "--json"));
  assert.equal(doc.status, "UNSUPPORTED");
  assert.deepEqual(doc.unsupported, ["blood"]);
  assert.deepEqual(doc.missing, []);
  assert.equal(doc.checks.blood.version, "blood 0.0.23");
  assert.equal(doc.checks.native.reason, "blocked");
  const output = rejected(...args);
  assert.match(output, /^unsupported\s+blood\s+blood 0\.0\.23/m);
  assert.match(output, /^blocked\s+native/m);
  const conversion = JSON.parse(rejected("convert", src, "fee", dir, "--json"));
  assert.match(conversion.error, /found blood 0\.0\.23/);
  for (const version of ["0.0.19", "0.0.20", "0.0.21", "0.0.22"]) {
    assert.ok(doc.checks.blood.remedy.includes(version));
    assert.ok(output.includes(version));
    assert.ok(conversion.error.includes(version));
  }
});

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
