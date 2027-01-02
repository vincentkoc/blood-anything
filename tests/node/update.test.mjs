import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { root } from "../../cli/system.mjs";

function installation(
  t,
  {
    linked = false,
    current = "0.2.0",
    latest = "0.3.0",
    tamper = false,
    missingUpdate = false,
    failAfterPromotion = false,
  } = {},
) {
  const { base } = project(t);
  const prefix = join(base, "prefix"),
    modules = join(prefix, "lib/node_modules"),
    dir = join(modules, "@vincentkoc/blood-anything"),
    fake = join(base, "fake"),
    log = join(base, "npm.log");
  mkdirSync(join(modules, "@vincentkoc"), { recursive: true });
  mkdirSync(fake);
  const contents = linked ? join(base, "development") : dir;
  mkdirSync(contents);
  cpSync(join(root, "cli"), join(contents, "cli"), { recursive: true });
  cpSync(join(root, "bin"), join(contents, "bin"), { recursive: true });
  symlinkSync(
    join(root, "node_modules"),
    join(contents, "node_modules"),
    "dir",
  );
  const pkg = JSON.parse(readFileSync(join(root, "package.json")));
  pkg.version = current;
  writeFileSync(join(contents, "package.json"), JSON.stringify(pkg));
  if (linked) symlinkSync(contents, dir, "dir");
  mkdirSync(join(prefix, "bin"));
  symlinkSync(
    join(dir, "bin/blood-anything.mjs"),
    join(prefix, "bin/blood-anything"),
  );
  writeFileSync(
    join(fake, "npm"),
    `#!${process.execPath}
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.TEST_NPM_LOG, JSON.stringify(args) + '\\n');
if (args[0] === 'root') {
  console.log(process.env.TEST_MODULES);
} else if (args[0] === 'view') {
  console.log(JSON.stringify(process.env.TEST_LATEST));
} else if (args[0] === 'install') {
  const prefix = args[args.indexOf('--prefix') + 1];
  if (process.env.TEST_PAUSE) {
    const marker = process.env.TEST_PAUSE;
    fs.writeFileSync(marker, prefix);
    const deadline = Date.now() + 15000;
    while (!fs.existsSync(marker + '.resume')) {
      if (Date.now() > deadline) process.exit(19);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
    fs.writeFileSync(marker + '.done', String(fs.existsSync(prefix)));
  }
  const dest = prefix + '/lib/node_modules/@vincentkoc/blood-anything';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (prefix !== fs.realpathSync(process.env.TEST_PREFIX)) {
    fs.cpSync(process.env.TEST_PACKAGE, dest, { recursive: true, dereference: false });
  }
  const pkg = dest + '/package.json';
  const data = JSON.parse(fs.readFileSync(pkg));
  data.version = process.env.TEST_LATEST;
  fs.writeFileSync(pkg, JSON.stringify(data));
  if (process.env.TEST_FAIL_AFTER_PROMOTION === '1' || process.env.TEST_MISSING_UPDATE === '1') {
    const lines = [
      '#!' + process.execPath,
      "import { realpathSync } from 'node:fs';",
      "import { fileURLToPath } from 'node:url';",
      "const location = realpathSync(fileURLToPath(new URL('../', import.meta.url)));",
      "if (process.argv.includes('--version')) console.log(process.env.TEST_LATEST);",
      "else if (process.env.TEST_MISSING_UPDATE === '1' || location === realpathSync(process.env.TEST_PACKAGE)) { console.log(JSON.stringify({error:'post-promotion failure'})); process.exitCode = 2; }",
      "else console.log(JSON.stringify({status:'OK', installed:process.env.TEST_LATEST}));"
    ];
    fs.writeFileSync(dest + '/bin/blood-anything.mjs', lines.join('\\n') + '\\n', { mode: 0o755 });
  }
  if (process.env.TEST_TAMPER === '1') {
    const bin = process.env.TEST_PREFIX + '/bin/blood-anything';
    fs.unlinkSync(bin);
    fs.symlinkSync(pkg, bin);
  }
} else {
  process.exit(1);
}
`,
    { mode: 0o755 },
  );
  const env = {
    ...process.env,
    PATH: fake + ":" + process.env.PATH,
    TEST_NPM_LOG: log,
    TEST_MODULES: modules,
    TEST_LATEST: latest,
    TEST_PACKAGE: contents,
    TEST_PREFIX: prefix,
    TEST_TAMPER: tamper ? "1" : "0",
    TEST_MISSING_UPDATE: missingUpdate ? "1" : "0",
    TEST_FAIL_AFTER_PROMOTION: failAfterPromotion ? "1" : "0",
  };
  const call = (...args) =>
    spawnSync(
      process.execPath,
      [join(dir, "bin/blood-anything.mjs"), ...args, "--json"],
      { env, cwd: base, encoding: "utf8" },
    );
  const calls = () => {
    try {
      return readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
    } catch {
      return [];
    }
  };
  return { prefix, dir, base, env, call, calls };
}

test("explicit npm update is limited to the running installation and verifies the result", (t) => {
  const { prefix, call, calls, base } = installation(t);
  writeFileSync(join(base, "sentinel"), "unchanged");
  const check = JSON.parse(call("update", "--check").stdout);
  assert.equal(check.installed, "0.2.0");
  assert.equal(check.npm_latest, "0.3.0");
  const view = calls().find((args) => args[0] === "view");
  for (const arg of [
    "@vincentkoc/blood-anything@latest",
    "--registry=https://registry.npmjs.org/",
    "--@vincentkoc:registry=https://registry.npmjs.org/",
  ])
    assert.ok(view.includes(arg));
  const result = call("update", "--manager", "npm", "--prefix", prefix);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    status: "OK",
    installed: "0.3.0",
    previous: "0.2.0",
    changed: true,
  });
  const after = call("update", "--check");
  assert.equal(after.status, 0, after.stdout + after.stderr);
  assert.equal(JSON.parse(after.stdout).installed, "0.3.0");
  const install = calls().find((args) => args[0] === "install");
  for (const arg of [
    "--global",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--registry=https://registry.npmjs.org/",
    "--@vincentkoc:registry=https://registry.npmjs.org/",
    "@vincentkoc/blood-anything@0.3.0",
  ])
    assert.ok(install.includes(arg));
  assert.notEqual(
    install[install.indexOf("--prefix") + 1],
    realpathSync(prefix),
  );
  assert.equal(readFileSync(join(base, "sentinel"), "utf8"), "unchanged");
});

test("unsupported managers, linked installs, wrong prefixes and downgrades never install", (t) => {
  const item = installation(t, { linked: true });
  assert.equal(
    item.call("update", "--manager", "npm", "--prefix", item.prefix).status,
    2,
  );
  assert.equal(
    item.call("update", "--manager", "brew", "--prefix", item.prefix).status,
    2,
  );
  assert.equal(
    item.call("update", "--manager", "npm", "--prefix", "relative").status,
    2,
  );
  assert.equal(
    item.calls().some((args) => args[0] === "install"),
    false,
  );
  const newer = installation(t, { current: "0.4.0" });
  const result = newer.call(
    "update",
    "--manager",
    "npm",
    "--prefix",
    newer.prefix,
  );
  assert.equal(result.status, 0, result.stdout);
  assert.equal(JSON.parse(result.stdout).changed, false);
  assert.equal(
    newer.calls().some((args) => args[0] === "install"),
    false,
  );
});

test("refuses an intermediate scope link and a different command before installing", (t) => {
  const linked = installation(t);
  const scope = join(linked.prefix, "lib/node_modules/@vincentkoc");
  const outside = join(linked.base, "outside-scope");
  renameSync(scope, outside);
  symlinkSync(outside, scope, "dir");
  assert.equal(
    linked.call("update", "--manager", "npm", "--prefix", linked.prefix).status,
    2,
  );
  assert.equal(
    linked.calls().some((args) => args[0] === "install" || args[0] === "view"),
    false,
  );

  const replaced = installation(t);
  const bin = join(replaced.prefix, "bin/blood-anything");
  unlinkSync(bin);
  const other = join(replaced.base, "other-command");
  writeFileSync(other, "different");
  symlinkSync(other, bin);
  assert.equal(
    replaced.call("update", "--manager", "npm", "--prefix", replaced.prefix)
      .status,
    2,
  );
  assert.equal(
    replaced
      .calls()
      .some((args) => args[0] === "install" || args[0] === "view"),
    false,
  );
});

test("refuses success if the command target changes during installation", (t) => {
  const item = installation(t, { tamper: true });
  const result = item.call(
    "update",
    "--manager",
    "npm",
    "--prefix",
    item.prefix,
  );
  assert.equal(result.status, 2);
  assert.match(
    JSON.parse(result.stdout).error,
    /updated command does not point/,
  );
});

test("rejects a target without update before replacing the running installation", (t) => {
  const item = installation(t, { missingUpdate: true });
  const result = item.call(
    "update",
    "--manager",
    "npm",
    "--prefix",
    item.prefix,
  );
  assert.equal(result.status, 2);
  assert.match(
    JSON.parse(result.stdout).error,
    /target 0.3.0 failed staged verification; current installation unchanged/,
  );
  const check = item.call("update", "--check");
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.equal(JSON.parse(check.stdout).installed, "0.2.0");
});

test("restores the original installation when post-promotion verification fails", (t) => {
  const item = installation(t, { failAfterPromotion: true });
  const result = item.call(
    "update",
    "--manager",
    "npm",
    "--prefix",
    item.prefix,
  );
  assert.equal(result.status, 2);
  assert.match(JSON.parse(result.stdout).error, /post-promotion failure/);
  const check = item.call("update", "--check");
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.equal(JSON.parse(check.stdout).installed, "0.2.0");
});

test("refuses an update while another update or recovery holds the lock", (t) => {
  const item = installation(t);
  mkdirSync(join(item.prefix, "lib/node_modules/.blood-anything-update.lock"));
  const result = item.call(
    "update",
    "--manager",
    "npm",
    "--prefix",
    item.prefix,
  );
  assert.equal(result.status, 2);
  assert.match(JSON.parse(result.stdout).error, /another update or recovery/);
  assert.equal(
    item.calls().some((args) => args[0] === "install"),
    false,
  );
  assert.equal(
    JSON.parse(item.call("update", "--check").stdout).installed,
    "0.2.0",
  );
});

for (const phase of [
  "staging",
  "backup",
  "promotion",
  "rollback",
  "commit",
  "reboot",
  ...(process.platform === "darwin" ? ["legacy reboot"] : []),
]) {
  test(`recovers through the public command after SIGKILL during ${phase}`, (t) => {
    const { prefix, base, env, dir } = installation(t);
    const bin = join(prefix, "bin/blood-anything");
    const hook = join(base, "interrupt.mjs");
    writeFileSync(
      hook,
      `
import fs from "node:fs";
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const phase = process.env.KILL_PHASE;
const interrupt = () => process.kill(process.pid, "SIGKILL");
const spawn = child.spawnSync;
child.spawnSync = (command, args, options) => {
  if (phase === "staging" && args.includes("install")) interrupt();
  return spawn(command, args, options);
};
const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  if (phase === "backup" && from === process.env.TEST_PACKAGE) interrupt();
  if (phase === "promotion" && to === process.env.TEST_PACKAGE) interrupt();
  if (phase === "commit" && to === process.env.TEST_BIN &&
      fs.realpathSync(to) === process.env.TEST_PACKAGE + "/bin/blood-anything.mjs") interrupt();
};
syncBuiltinESMExports();
`,
    );
    const args = ["update", "--manager", "npm", "--prefix", prefix, "--json"];
    const dirPath = realpathSync(dir);
    const interrupt = (point) =>
      spawnSync(process.execPath, ["--import", hook, bin, ...args], {
        env: {
          ...env,
          KILL_PHASE: point,
          TEST_PACKAGE: dirPath,
          TEST_BIN: realpathSync(prefix) + "/bin/blood-anything",
        },
        cwd: base,
        encoding: "utf8",
      });
    const killed = interrupt(
      phase === "rollback"
        ? "promotion"
        : phase.endsWith("reboot")
          ? "backup"
          : phase,
    );
    assert.equal(killed.signal, "SIGKILL", killed.stdout + killed.stderr);
    if (phase.endsWith("reboot")) {
      const lock = join(prefix, "lib/node_modules/.blood-anything-update.lock");
      const file = join(lock, "owner.json");
      const owner = JSON.parse(readFileSync(file, "utf8"));
      const bootHook = join(base, "boot.mjs");
      writeFileSync(
        bootHook,
        `
import fs from "node:fs";
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const boot = "00000000-0000-4000-8000-000000000002";
const read = fs.readFileSync, spawn = child.spawnSync;
fs.readFileSync = (file, ...args) =>
  file === "/proc/sys/kernel/random/boot_id" ? boot : read(file, ...args);
child.spawnSync = (cmd, args, opts) =>
  cmd === "/usr/sbin/sysctl" && args[1] === "kern.bootsessionuuid"
    ? { status: 0, stdout: boot } : spawn(cmd, args, opts);
syncBuiltinESMExports();
`,
      );
      env.NODE_OPTIONS = '--import="' + bootHook + '"';
      const stale = {
        pid: process.pid,
        boot: "00000000-0000-4000-8000-000000000001",
      };
      if (phase === "legacy reboot") {
        delete owner.volume;
      } else if (process.platform === "darwin") {
        const refuse = (metadata) => {
          writeFileSync(file, JSON.stringify(metadata));
          const result = spawnSync(bin, ["--version"], {
            cwd: base,
            env,
            encoding: "utf8",
          });
          assert.equal(result.status, 2, result.stdout);
          assert.match(result.stderr, /identity|volume/i);
          assert.equal(
            realpathSync(bin),
            realpathSync(join(lock, "recovery.mjs")),
          );
        };
        refuse({
          ...owner,
          ...stale,
          volume: "00000000-0000-4000-8000-000000000003",
        });
        for (const entry of [owner.lock, owner.original, owner.staged])
          entry.dev++;
        refuse({ ...owner, ...stale, volume: undefined });
        refuse({
          ...owner,
          ...stale,
          boot: "00000000-0000-4000-8000-000000000002",
        });
        refuse({
          ...owner,
          ...stale,
          lock: { ...owner.lock, ino: owner.lock.ino + 1 },
        });
      }
      writeFileSync(file, JSON.stringify({ ...owner, ...stale }));
      writeFileSync(join(lock, "recovery-claim-0"), JSON.stringify(stale));
    }
    if (phase === "rollback") {
      const again = interrupt("backup");
      assert.equal(again.signal, "SIGKILL", again.stdout + again.stderr);
    }
    const invoke = (...argv) => {
      const result = spawnSync(bin, argv, { cwd: base, env, encoding: "utf8" });
      assert.equal(
        result.status,
        0,
        String(result.error ?? result.stderr) + result.stdout,
      );
      return result.stdout.trim();
    };
    assert.equal(invoke("--version"), phase === "commit" ? "0.3.0" : "0.2.0");
    assert.equal(
      realpathSync(bin),
      realpathSync(join(dir, "bin/blood-anything.mjs")),
    );
    assert.equal(JSON.parse(invoke(...args)).installed, "0.3.0");
    assert.equal(
      JSON.parse(invoke("update", "--check", "--json")).installed,
      "0.3.0",
    );
  });
}

test("leaves a surviving npm install alone after SIGKILL and recovers when it exits", async (t) => {
  const { base, prefix, env, call } = installation(t);
  const marker = join(base, "writing");
  const args = ["update", "--manager", "npm", "--prefix", prefix];
  const child = spawn(join(prefix, "bin/blood-anything"), args, {
    cwd: base,
    env: { ...env, TEST_PAUSE: marker },
    stdio: "ignore",
  });
  const exit = once(child, "exit");
  const waitFor = async (path) => {
    for (let i = 0; i < 400 && !existsSync(path); i++) await delay(25);
    assert.ok(existsSync(path), path);
  };
  let busy;
  try {
    await waitFor(marker);
    child.kill("SIGKILL");
    assert.equal((await exit)[1], "SIGKILL");
    busy = call(...args);
  } finally {
    writeFileSync(marker + ".resume", "");
  }
  await waitFor(marker + ".done");
  assert.equal(readFileSync(marker + ".done", "utf8"), "true");
  assert.equal(busy.status, 2);
  assert.match(JSON.parse(busy.stdout).error, /npm|pending/);
  let retry;
  for (let i = 0; i < 20; i++) {
    retry = call(...args);
    if (retry.status === 0) break;
    await delay(50);
  }
  assert.equal(retry.status, 0, retry.stdout);
  assert.equal(JSON.parse(retry.stdout).installed, "0.3.0");
});

test("refuses a command that depends on a package alias before switching", (t) => {
  const { prefix, dir, call, calls } = installation(t);
  const bin = join(prefix, "bin/blood-anything");
  symlinkSync("bin/blood-anything.mjs", join(dir, "alias"));
  unlinkSync(bin);
  symlinkSync(join(dir, "alias"), bin);
  const result = call("update", "--manager", "npm", "--prefix", prefix);
  assert.equal(result.status, 2);
  assert.match(JSON.parse(result.stdout).error, /direct link/);
  assert.equal(
    calls().some(([op]) => op === "install"),
    false,
  );
});

test("a failed flush of the promoted package cannot report success", (t) => {
  const { base, dir, prefix, env, call } = installation(t);
  const hook = join(base, "fail-flush.mjs");
  writeFileSync(
    hook,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const rename = fs.renameSync;
const flush = fs.fsyncSync;
let promoted = false;
fs.renameSync = (from, to) => {
  rename(from, to);
  if (to === process.env.DEST && !from.endsWith("/previous")) promoted = true;
};
fs.fsyncSync = (fd) => {
  if (promoted) {
    promoted = false;
    throw new Error("simulated disk flush failure");
  }
  flush(fd);
};
syncBuiltinESMExports();
`,
  );
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      hook,
      join(prefix, "bin/blood-anything"),
      "update",
      "--manager",
      "npm",
      "--prefix",
      prefix,
      "--json",
    ],
    { env: { ...env, DEST: realpathSync(dir) }, cwd: base, encoding: "utf8" },
  );
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(JSON.parse(result.stdout).error, /simulated disk flush failure/);
  assert.equal(JSON.parse(call("update", "--check").stdout).installed, "0.2.0");
  assert.equal(
    call("update", "--manager", "npm", "--prefix", prefix).status,
    0,
  );
});
