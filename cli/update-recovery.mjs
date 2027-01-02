#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const stat = (p) => lstatSync(p, { throwIfNoEntry: false });
const same = (s, id) => s && id && s.dev === id.dev && s.ino === id.ino;
const id = (s) => ({ dev: s.dev, ino: s.ino });
const insist = (condition, message) => {
  if (!condition) throw new Error(message);
};
const live = (pid) => {
  try {
    process.kill(pid, 0);
    if (process.platform === "linux") {
      // An unreaped child still has a PID but can no longer write to staging.
      const status = readFileSync("/proc/" + pid + "/stat", "utf8");
      if (status.startsWith(") Z ", status.lastIndexOf(")"))) return false;
    }
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    return true;
  }
};

export function syncPath(path) {
  const fd = openSync(path, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
export function syncTree(path) {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink()) return;
  if (entry.isDirectory()) {
    for (const name of readdirSync(path)) syncTree(join(path, name));
  } else {
    insist(entry.isFile(), "unsupported file in installation: " + path);
  }
  syncPath(path);
}
export function durableRename(source, destination) {
  renameSync(source, destination);
  const from = dirname(source),
    to = dirname(destination);
  syncPath(to);
  if (to !== from) syncPath(from);
}
export function syncAncestors(path, stop) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    syncPath(dir);
    if (dir === stop) return;
    insist(dir !== dirname(dir), "staging path is outside the lock");
  }
}
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function validOptionalUuid(value) {
  return (
    value == null || (typeof value === "string" && uuidPattern.test(value))
  );
}
function bootId() {
  try {
    const value =
      process.platform === "linux"
        ? readFileSync("/proc/sys/kernel/random/boot_id", "utf8")
        : process.platform === "darwin"
          ? spawnSync("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"], {
              encoding: "utf8",
              timeout: 5000,
            }).stdout
          : null;
    const result = value?.trim().toLowerCase();
    return uuidPattern.test(result) ? result : null;
  } catch {
    return null;
  }
}
function volumeId(path) {
  try {
    const df = spawnSync("/bin/df", ["-P", realpathSync(path)], {
      encoding: "utf8",
      timeout: 5000,
    });
    if (df.status !== 0) return null;
    const lines = df.stdout.trim().split("\n");
    if (lines.length !== 2) return null;
    const device = lines[1].trim().split(/\s+/)[0];
    if (!/^\/dev\/disk[0-9]+(?:s[0-9]+)*$/.test(device)) return null;
    const info = spawnSync("/usr/sbin/diskutil", ["info", "-plist", device], {
      timeout: 10000,
    });
    if (info.status !== 0) return null;
    const result = spawnSync(
      "/usr/bin/plutil",
      ["-extract", "VolumeUUID", "raw", "-"],
      { input: info.stdout, encoding: "utf8", timeout: 5000 },
    );
    const value =
      result.status === 0 ? result.stdout.trim().toLowerCase() : null;
    return uuidPattern.test(value) ? value : null;
  } catch {
    return null;
  }
}
function aliveInBoot(pid, oldBoot, currentBoot) {
  if (oldBoot && currentBoot && oldBoot !== currentBoot) return false;
  return live(pid);
}
function paths(prefix) {
  const modules = join(prefix, "lib/node_modules");
  return {
    modules,
    lock: join(modules, ".blood-anything-update.lock"),
    packageDir: join(modules, "@vincentkoc/blood-anything"),
    bin: join(prefix, "bin/blood-anything"),
  };
}
function readState(lock) {
  const file = join(lock, "owner.json");
  insist(
    stat(lock)?.isDirectory() && stat(file)?.isFile(),
    "another update or recovery is pending (unknown lock)",
  );
  const state = JSON.parse(readFileSync(file, "utf8"));
  insist(
    state.format === 1 &&
      Number.isSafeInteger(state.pid) &&
      state.pid > 0 &&
      validOptionalUuid(state.boot) &&
      validOptionalUuid(state.volume) &&
      typeof state.prefix === "string" &&
      paths(state.prefix).lock === lock &&
      typeof state.link === "string" &&
      state.original &&
      state.lock,
    "unknown update lock metadata",
  );
  const lockStat = stat(lock);
  const currentBoot = process.platform === "darwin" ? bootId() : null;
  if (state.volume && state.boot && currentBoot && state.boot !== currentBoot) {
    const volume = volumeId(lock);
    insist(
      volume && state.volume === volume,
      "update volume identity changed or unavailable",
    );
    const oldDev = state.lock.dev;
    for (const recorded of [state.original, state.lock, state.staged]) {
      if (recorded && recorded.dev === oldDev) recorded.dev = lockStat.dev;
    }
  }
  insist(same(lockStat, state.lock), "update lock identity changed");
  return state;
}
function writeState(lock, state) {
  const temp = join(lock, "owner.next");
  writeFileSync(temp, JSON.stringify(state), { mode: 0o600 });
  syncPath(temp);
  durableRename(temp, join(lock, "owner.json"));
}
function replaceBin(bin, target, expected) {
  const current = stat(bin);
  insist(
    current?.isSymbolicLink() && readlinkSync(bin) === expected,
    "command link changed during update",
  );
  const temp = join(
    dirname(bin),
    ".blood-anything-link-" +
      process.pid +
      "-" +
      Math.random().toString(36).slice(2),
  );
  try {
    symlinkSync(target, temp);
    syncPath(dirname(bin));
    durableRename(temp, bin);
  } finally {
    rmSync(temp, { force: true });
  }
}
function retire(lock, modules) {
  const temp = mkdtempSync(join(modules, ".blood-anything-retired-"));
  try {
    syncPath(modules);
    durableRename(lock, join(temp, "owned"));
    rmSync(temp, { recursive: true, force: true });
    syncPath(modules);
  } catch (error) {
    throw new Error("could not retire update state at " + temp, {
      cause: error,
    });
  }
}
export function retireUpdate(lock, prefix) {
  retire(lock, paths(prefix).modules);
}
export function acquireUpdate(prefix, original, link) {
  const { modules, lock } = paths(prefix);
  const temp = mkdtempSync(join(modules, ".blood-anything-stage-"));
  try {
    const volume = process.platform === "darwin" ? volumeId(temp) : null;
    insist(
      process.platform !== "darwin" || volume,
      "cannot identify update volume",
    );
    const state = {
      format: 1,
      pid: process.pid,
      boot: bootId(),
      volume,
      prefix,
      original: id(original),
      link,
      lock: id(stat(temp)),
    };
    writeFileSync(join(temp, "owner.json"), JSON.stringify(state), {
      mode: 0o600,
      flag: "wx",
    });
    copyFileSync(fileURLToPath(import.meta.url), join(temp, "recovery.mjs"));
    chmodSync(join(temp, "recovery.mjs"), 0o700);
    syncPath(join(temp, "owner.json"));
    syncPath(join(temp, "recovery.mjs"));
    syncPath(temp);
    // This directory is nonempty, so another conforming publisher cannot replace it.
    insist(!stat(lock), "another update or recovery is pending at " + lock);
    durableRename(temp, lock);
    return lock;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
export function armUpdate(lock, staged) {
  const state = readState(lock);
  insist(state.pid === process.pid, "update lock owner changed");
  const p = paths(state.prefix);
  state.staged = id(staged);
  writeState(lock, state);
  replaceBin(p.bin, join(lock, "recovery.mjs"), state.link);
}
export function restoreBin(lock) {
  const state = readState(lock);
  const p = paths(state.prefix);
  replaceBin(p.bin, state.link, join(lock, "recovery.mjs"));
}
function claimLock(lock, mode) {
  let state = readState(lock);
  const currentBoot = bootId();
  const allowed = () =>
    mode === "worker"
      ? aliveInBoot(state.pid, state.boot, currentBoot)
      : mode === "own"
        ? state.pid === process.pid
        : !aliveInBoot(state.pid, state.boot, currentBoot);
  insist(allowed(), "another update or recovery is pending at " + lock);
  const originalLock = state.lock;
  const originalOwner = state.pid;
  const candidate = join(
    lock,
    "claim-candidate-" +
      process.pid +
      "-" +
      Math.random().toString(36).slice(2),
  );
  writeFileSync(
    candidate,
    JSON.stringify({ pid: process.pid, boot: currentBoot }),
    { flag: "wx", mode: 0o600 },
  );
  syncPath(candidate);
  let claim;
  try {
    for (let index = 0; ; index++) {
      claim = join(lock, "recovery-claim-" + index);
      try {
        linkSync(candidate, claim);
        syncPath(lock);
        break;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        const existing = stat(claim);
        insist(existing?.isFile(), "unknown recovery claim");
        const contents = readFileSync(claim, "utf8");
        const owner = /^[1-9][0-9]*$/.test(contents)
          ? { pid: Number(contents), boot: null }
          : JSON.parse(contents);
        insist(
          Number.isSafeInteger(owner.pid) &&
            owner.pid > 0 &&
            validOptionalUuid(owner.boot),
          "unknown recovery claim",
        );
        insist(
          !aliveInBoot(owner.pid, owner.boot, currentBoot),
          "another recovery is pending at " + claim,
        );
      }
    }
  } finally {
    rmSync(candidate, { force: true });
    syncPath(lock);
  }
  state = readState(lock);
  insist(
    same(stat(lock), originalLock) &&
      same(state.lock, originalLock) &&
      state.pid === originalOwner,
    "update lock changed during recovery",
  );
  insist(allowed(), "another update or recovery is pending at " + lock);
  return state;
}
export function recoverUpdate(lock, own = false) {
  const state = claimLock(lock, own ? "own" : "recovery");
  const p = paths(state.prefix),
    backup = join(lock, "previous"),
    rejected = join(lock, "rejected");
  const bin = stat(p.bin);
  insist(bin?.isSymbolicLink(), "command link changed during recovery");
  const link = readlinkSync(p.bin),
    recovery = join(lock, "recovery.mjs");
  insist(
    link === state.link || link === recovery,
    "command link changed during recovery",
  );
  let current = stat(p.packageDir),
    previous = stat(backup);
  if (previous && same(current, state.staged) && link === state.link) {
    insist(same(previous, state.original), "backup identity changed");
    retire(lock, p.modules);
    return;
  }
  if (previous) {
    insist(same(previous, state.original), "backup identity changed");
    if (current) {
      insist(
        same(current, state.staged) && !stat(rejected),
        "installation changed during recovery",
      );
      durableRename(p.packageDir, rejected);
    }
    durableRename(backup, p.packageDir);
    current = stat(p.packageDir);
  }
  insist(
    same(current, state.original),
    "original installation unavailable during recovery",
  );
  if (link === recovery) replaceBin(p.bin, state.link, recovery);
  retire(lock, p.modules);
}
export function recoverPending(prefix) {
  const { lock } = paths(prefix);
  if (stat(lock)) recoverUpdate(lock);
}

const self = fileURLToPath(import.meta.url);
if (
  process.argv[1] &&
  stat(process.argv[1]) &&
  realpathSync(process.argv[1]) === self
) {
  try {
    const lock = dirname(self);
    if (process.argv[1] === self && process.argv[2] === "install") {
      const prefix = process.argv[3],
        target = process.argv[4];
      insist(
        dirname(prefix) === lock && stat(prefix)?.isDirectory(),
        "invalid npm staging prefix",
      );
      insist(/^\d+\.\d+\.\d+$/.test(target), "invalid npm target");
      claimLock(lock, "worker");
      // Keep the claimed PID until npm exits, even if the updater is killed.
      process.chdir(prefix);
      process.execve(
        "/usr/bin/env",
        [
          "env",
          "npm",
          "install",
          "--global",
          "--prefix",
          prefix,
          "--registry=https://registry.npmjs.org/",
          "--@vincentkoc:registry=https://registry.npmjs.org/",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
          "@vincentkoc/blood-anything@" + target,
        ],
        process.env,
      );
    } else {
      const state = readState(lock);
      recoverUpdate(lock);
      const result = spawnSync(
        join(state.prefix, "bin/blood-anything"),
        process.argv.slice(2),
        { stdio: "inherit" },
      );
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  } catch (error) {
    console.error("blood-anything recovery failed: " + error.message);
    process.exitCode = 2;
  }
}
