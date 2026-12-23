// Run the installed CLI in a fresh project with no Python executable on PATH.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const repo = fileURLToPath(new URL("../", import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), "blood-install-"));
const npmEnv = {
  ...process.env,
  npm_config_audit: "false",
  npm_config_fund: "false",
  npm_config_ignore_scripts: "true",
};
function invoke(exe, args, env = npmEnv, status = 0) {
  const result = spawnSync(exe, args, {
    env,
    cwd,
    encoding: "utf8",
    timeout: 180000,
  });
  if (result.error) throw result.error;
  assert.equal(
    result.status,
    status,
    [exe, ...args, result.stderr, result.stdout].join("\n").slice(-4000),
  );
  return result.stdout.trim();
}
try {
  let binary = process.argv[2] && resolve(process.argv[2]);
  if (!binary) {
    const packed = JSON.parse(
      invoke("npm", ["pack", "--json", "--pack-destination", cwd, repo]),
    )[0];
    for (const file of [
      "cli/main.mjs",
      "blood_anything/drivers/runner.blood.in",
      "blood_anything/binding.mjs",
      "skills/blood-anything/SKILL.md",
    ]) {
      assert.ok(
        packed.files.some((f) => f.path === file),
        "missing " + file,
      );
    }
    assert.ok(
      !packed.files.some((f) =>
        /(^|\/)(\.ports|\.blood|\.git|tests|node_modules)\//.test(f.path),
      ),
    );
    invoke("npm", [
      "install",
      "--ignore-scripts",
      "--prefix",
      cwd,
      join(cwd, packed.filename),
    ]);
    assert.equal(
      invoke("npx", ["--no-install", "blood-anything", "--version"]),
      packed.version,
    );
    binary = join(cwd, "node_modules", ".bin", "blood-anything");
  }
  const tools = join(cwd, "tools");
  mkdirSync(tools);
  symlinkSync(process.execPath, join(tools, "node"));
  for (const tool of [
    "blood",
    "clang",
    "ld",
    "as",
    "xcrun",
    "ar",
    "gcc",
    "cc",
    "ld.lld",
  ]) {
    const full = process.env.PATH.split(delimiter)
      .map((dir) => join(dir, tool))
      .find(existsSync);
    if (full) symlinkSync(full, join(tools, tool));
  }
  const env = { ...process.env, PATH: tools };
  const run = (args, status = 0) =>
    JSON.parse(invoke(binary, [...args, "--json"], env, status));
  const doctor = run(["doctor"]);
  assert.equal(doctor.checks.python3.ok, false);
  assert.equal(doctor.status, "OK");
  assert.equal(run(["setup", "--dry-run"]).status, "PREVIEW");
  assert.equal(run(["setup"]).status, "INSTALLED");
  for (const file of [
    "pricing.mjs",
    "cases.json",
    "port_tests.blood",
    "properties.json",
    "wrong.blood",
    "shipping.blood",
  ])
    copyFileSync(join(repo, "examples", file), join(cwd, file));
  const port = run([
    "convert",
    "pricing.mjs",
    "shipping",
    "fast",
    "--cases",
    "cases.json",
    "--props",
    "properties.json",
    "--tests",
    "port_tests.blood",
    "--seed",
    "7",
  ]);
  assert.equal(port.matched, 103);
  assert.equal(port.native_test_count, 1);
  assert.equal(run(["brief", "fast"]).stage, "passed");
  assert.deepEqual(run(["call", "fast", "cases.json"]).results, [795, 0, 0]);
  assert.equal(
    run(["library", "fast", "fees", "--name", "fees"]).consumer_matches,
    103,
  );
  assert.equal(run(["export", "fast", "offline"]).status, "EXPORTED");
  const failure = run(
    [
      "convert",
      "pricing.mjs",
      "shipping",
      "broken",
      "--cases",
      "cases.json",
      "--port",
      "wrong.blood",
      "--seed",
      "42",
    ],
    1,
  );
  assert.equal(failure.matched_by_group.recorded, 3);
  assert.deepEqual(failure.first_mismatch.args, [5000, false]);
  run(["export", "broken", "rejected"], 2);
  assert.equal(existsSync(join(cwd, "rejected")), false);
  copyFileSync(join(cwd, "shipping.blood"), join(cwd, "broken", "port.blood"));
  assert.equal(run(["gate", "broken", "--seed", "42"]).matched, 103);
  rmSync(join(cwd, "pricing.mjs"));
  assert.equal(run(["brief", "fast"]).stage, "blocked");
  const { batch } = await import(
    pathToFileURL(join(cwd, "offline", "index.mjs"))
  );
  assert.deepEqual(
    batch(JSON.parse(readFileSync(join(cwd, "cases.json")))),
    [795, 0, 0],
  );
  console.log(
    "Installed CLI passed without Python on PATH. Matched 103 calls, caught and repaired the boundary bug, checked source and binary exports.",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
