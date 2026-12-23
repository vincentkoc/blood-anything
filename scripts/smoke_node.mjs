// Run the installed CLI in a fresh project with no Python executable on PATH.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  renameSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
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
      "LICENSE",
      "CHANGELOG.md",
      "cli/main.mjs",
      "cli/bind.mjs",
      "cli/bind.d.mts",
      "cli/rust/observer.rs.in",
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
    invoke(process.execPath, [
      join(repo, "scripts/check_guides.mjs"),
      join(cwd, "node_modules", "@vincentkoc", "blood-anything"),
    ]);
    copyFileSync(
      join(repo, "tests/node/binding.types.mts"),
      join(cwd, "consumer.mts"),
    );
    invoke(process.execPath, [
      join(repo, "node_modules/typescript/bin/tsc"),
      "--strict",
      "--noEmit",
      "--target",
      "es2022",
      "--module",
      "nodenext",
      join(cwd, "consumer.mts"),
    ]);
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
  const pin = run(["toolchain", "info"]);
  assert.equal(pin.version, "0.0.19");
  assert.equal(run(["toolchain", "guide", "std"]).topic, "std");
  assert.match(pin.sha256, /^[a-f0-9]{64}$/);
  const doctor = run(["doctor", "--language", "typescript", "--build"]);
  assert.equal(doctor.checks.source.matched, 3);
  assert.equal(doctor.checks.native.tests, 1);
  assert.equal(doctor.checks.native.matched, 2);
  assert.deepEqual(run(["doctor", "--language", "python"], 2).missing, [
    "python3",
  ]);
  assert.equal(doctor.checks.python3.ok, false);
  assert.equal(doctor.status, "OK");
  assert.equal(run(["setup", "--dry-run"]).status, "PREVIEW");
  assert.equal(run(["setup"]).status, "INSTALLED");
  const installed = join(cwd, ".agents/skills/blood-anything");
  for (const topic of run(["guide"]).topics) {
    const path =
      topic === "workflow" ? "SKILL.md" : "references/" + topic + ".md";
    assert.equal(
      run(["guide", topic]).markdown,
      readFileSync(join(installed, path), "utf8"),
    );
  }
  for (const file of [
    "pricing.mjs",
    "exercise.mjs",
    "cases.json",
    "port_tests.blood",
    "properties.json",
    "wrong.blood",
    "shipping.blood",
  ])
    copyFileSync(join(repo, "examples", file), join(cwd, file));
  const ranked = run(["worth-it", ".", "exercise.mjs", "--limit", "1"]);
  assert.equal(ranked.functions[0].name, "shipping");
  assert.equal(ranked.functions[0].calls, 3);
  const port = run([
    "convert",
    "pricing.mjs",
    "shipping",
    "fast",
    "--from-tests",
    "exercise.mjs",
    "--props",
    "properties.json",
    "--tests",
    "port_tests.blood",
    "--seed",
    "7",
  ]);
  assert.equal(port.matched, 103);
  assert.deepEqual(
    JSON.parse(readFileSync(join(cwd, "fast", "cases.json"), "utf8")),
    JSON.parse(readFileSync(join(cwd, "cases.json"), "utf8")),
  );
  assert.equal(port.native_test_count, 1);
  const challenge = run(["fuzz", "fast", "--count", "25", "--seed", "7"]);
  assert.equal(challenge.added, 50);
  assert.equal(challenge.matched, 153);
  assert.equal(run(["drift", "fast"]).matched, 103);
  writeFileSync(
    join(cwd, "revision.mjs"),
    readFileSync(join(cwd, "pricing.mjs"), "utf8").replace(">= 5000", "> 5000"),
  );
  const drift = run(["drift", "fast", "--source", "revision.mjs"], 1);
  assert.equal(drift.status, "FAIL");
  assert.deepEqual(drift.first_mismatch.args, [5000, false]);
  assert.equal(run(["canary", "fast"]).rejected, 103);
  assert.equal(run(["challenge", "fast", "cases.json"]).status, "PASS");
  assert.equal(
    run(["report", "fast", "--junit", "results.xml", "--markdown", "result.md"])
      .matched,
    103,
  );
  assert.match(
    readFileSync(join(cwd, "results.xml"), "utf8"),
    /failures="0" errors="0"/,
  );
  assert.ok(
    !readFileSync(join(cwd, "result.md"), "utf8").includes("pricing.mjs"),
  );
  assert.equal(run(["brief", "fast"]).stage, "passed");
  const scan = run(["summary", ".", "--workspaces", "fast"]);
  const row = scan.rows.find(
    (x) => x.name === "shipping" && x.path === "pricing.mjs",
  );
  assert.equal(row.stage, "passed");
  const detail = run(["inspect", ".", row.id, "--workspaces", "fast"]);
  assert.equal(detail.verification.matched, 103);
  assert.ok(!JSON.stringify(detail).includes(cwd));
  const timing = run([
    "bench",
    "fast",
    "--rounds",
    "2",
    "--cases",
    "cases.json",
  ]);
  assert.equal(timing.calls_per_batch, 3);
  assert.equal(timing.samples_ms.native.length, 2);
  const sweep = run(["bench", "fast", "--batch-sizes", "1,8", "--rounds", "1"]);
  assert.equal(sweep.sweep.length, 2);
  assert.equal(sweep.sustained_from, null);
  assert.equal(run(["shadow", "fast"]).mode, "shadow");
  assert.equal(run(["route", "fast"]).gate_id, port.gate_id);
  assert.equal(run(["enable", "fast"]).mode, "native");
  if (!process.argv[2]) {
    const consumer = `
    import {bind,call} from "@vincentkoc/blood-anything";
    const fee=await bind("./pricing.mjs","shipping","fast");
    console.log(JSON.stringify([fee(4999,false),...call("fast",[[5000,false],[0,true]])]));
   `;
    assert.deepEqual(
      JSON.parse(
        invoke(process.execPath, ["--input-type=module", "-e", consumer], env),
      ),
      [795, 0, 0],
    );
  }
  assert.equal(run(["disable", "fast"]).mode, "original");
  assert.deepEqual(run(["call", "fast", "cases.json"]).results, [795, 0, 0]);
  assert.equal(
    run(["library", "fast", "fees", "--name", "fees"]).consumer_matches,
    103,
  );
  assert.equal(run(["export", "fast", "offline"]).status, "EXPORTED");
  const contract = run(["contract", "save", "fast", "sample.json"]);
  assert.equal(contract.scope, "gate");
  assert.equal(contract.total, 103);
  assert.equal(contract.approval, false);
  assert.equal(contract.client_pinned, true);
  const pinArgs = ["--sha256", contract.sha256];
  assert.equal(
    run(["contract", "inspect", "sample.json", ...pinArgs]).status,
    "INSPECTED",
  );
  assert.equal(
    run(["contract", "inspect", "sample.json", "--sha256", "0".repeat(64)], 2)
      .status,
    "ERROR",
  );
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
  assert.deepEqual(run(["shrink", "broken"]).best.args, [5000, false]);
  assert.equal(
    run(["report", "broken", "--junit", "failure.xml"], 1).status,
    "FAIL",
  );
  assert.match(readFileSync(join(cwd, "failure.xml"), "utf8"), /failures="1"/);
  run(["export", "broken", "rejected"], 2);
  assert.equal(existsSync(join(cwd, "rejected")), false);
  copyFileSync(join(cwd, "shipping.blood"), join(cwd, "broken", "port.blood"));
  assert.equal(run(["gate", "broken", "--seed", "42"]).matched, 103);
  rmSync(join(cwd, "pricing.mjs"));
  assert.equal(run(["brief", "fast"]).stage, "blocked");
  // Verify the candidate and export without the source or the original workspace.
  renameSync(join(cwd, "fast"), join(cwd, "archived"));
  const replayed = run([
    "contract",
    "check",
    "sample.json",
    "shipping.blood",
    ...pinArgs,
  ]);
  assert.equal(replayed.matched, 103);
  assert.equal(replayed.approval, false);
  assert.equal(replayed.native_test_count, 1);
  const distribution = run([
    "contract",
    "client",
    "sample.json",
    "offline",
    ...pinArgs,
  ]);
  assert.equal(distribution.status, "PASS");
  assert.equal(distribution.matched, 103);
  assert.equal(distribution.candidate, "client");
  assert.equal(existsSync(join(cwd, "fast")), false);
  const { batch } = await import(
    pathToFileURL(join(cwd, "offline", "index.mjs"))
  );
  assert.deepEqual(
    batch(JSON.parse(readFileSync(join(cwd, "cases.json")))),
    [795, 0, 0],
  );
  const walkthrough = run(["demo", "first project", "--with-skill"]);
  assert.equal(walkthrough.status, "PASS");
  assert.equal(walkthrough.consumer_matches, 103);
  assert.equal(walkthrough.rejected, 103);
  assert.deepEqual(walkthrough.counterexample.args, [5000, false]);
  assert.ok(
    existsSync(join(cwd, "first project", walkthrough.skill, "SKILL.md")),
  );
  rmSync(join(cwd, "first project", "pricing.mjs"));
  rmSync(join(cwd, "first project", "work"), { recursive: true });
  assert.equal(
    invoke(process.execPath, ["first project/check.mjs"], env),
    "Shipping boundary verified.",
  );
  assert.equal(run(["demo", "first project"], 2).status, "ERROR");
  const prepared = run([
    "demo",
    "shop kit",
    "--example",
    "shop",
    "--prepare-only",
  ]);
  assert.equal(prepared.status, "PREPARED");
  renameSync(join(cwd, "shop kit", "source"), join(cwd, "shop"));
  assert.equal(run(["project", "shop"]).steps.at(-1).wave, 2);
  const group = ["batch", "shop/manifest.json", "batch-ports"];
  assert.equal(run([...group, "--dry-run"]).status, "PREVIEW");
  assert.equal(existsSync(join(cwd, "batch-ports")), false);
  assert.equal(run(group).passed, 2);
  assert.ok(
    run([...group, "--resume"]).units.every((u) => u.action === "reused"),
  );
  assert.equal(
    run(["obligations", "shop", "--workspaces", "batch-ports"]).counts.tested,
    2,
  );
  const workspace = run([
    "compose",
    "batch-ports",
    "shop/checkout.blood",
    "checkout",
    "--name",
    "checkout",
  ]);
  assert.deepEqual(
    workspace.libraries.map((l) => l.consumer_matches),
    [45, 43],
  );
  run(["app", "record", "shop/commands.json", "app-check"]);
  const inspected = run(["app", "inspect", "app-check", "--limit", "2"]);
  assert.equal(inspected.total, 8);
  assert.equal(inspected.rows.length, 2);
  assert.equal(inspected.next_offset, 2);
  const appGate = run(["app", "gate", "app-check", "--package", "checkout"]);
  assert.equal(appGate.matched, 8);
  assert.equal(run(["app", "drift", "app-check"]).matched, 8);
  assert.equal(
    run(["app", "export", "app-check", "release"]).binary_sha256,
    appGate.binary_sha256,
  );
  rmSync(join(cwd, "shop", "entry.mjs"));
  assert.equal(
    run(["app", "replay", "app-check", "--binary", "release/app"]).matched,
    8,
  );
  for (const dir of ["shop", "batch-ports", "app-check", "checkout"])
    rmSync(join(cwd, dir), { recursive: true });
  assert.equal(
    invoke(join(cwd, "release", "app"), ["guest", "expired"], env),
    "795",
  );
  assert.equal(invoke(join(cwd, "release", "app"), ["🙂🙂🙂🙂"], env), "0");
  console.log(
    "Two packages replayed 88 calls and the independent app matched 8 CLI cases.",
  );
  console.log(
    "Installed CLI passed without Python on PATH. Matched 103 calls, caught and repaired the boundary bug, checked source and binary exports.",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
