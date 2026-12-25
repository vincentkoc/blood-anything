import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const version = readJson(join(root, "package.json")).version;

export function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

export function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function readJson(path) {
  const content = readFileSync(path, "utf8");
  try {
    return JSON.parse(content);
  } catch {
    throw new Error("invalid JSON in " + basename(path));
  }
}

export function requireExecutable(path) {
  ensure(lstatSync(path).isFile(), "expected a regular executable");
  try {
    accessSync(path, constants.X_OK);
  } catch (error) {
    throw new Error("missing execution permission on the native program", {
      cause: error,
    });
  }
}

export function newDirectory(path, mode = 0o700) {
  // An export can live under a private workspace. Share only the requested leaf.
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  ensure(
    !lstatSync(path, { throwIfNoEntry: false }),
    path + " already exists; choose a new directory",
  );
  mkdirSync(path, { mode });
}

export function write(path, data, mode = 0o600) {
  const tmp = join(dirname(path), ".write-" + randomBytes(10).toString("hex"));
  try {
    writeFileSync(tmp, data, { mode, flag: "wx" });
    renameSync(tmp, path);
  } finally {
    if (existsSync(tmp)) rmSync(tmp);
  }
}

export function save(path, doc, mode) {
  write(path, JSON.stringify(doc, null, 2) + "\n", mode);
}

export function scratch(action) {
  const dir = mkdtempSync(join(tmpdir(), "blood-anything-"));
  try {
    return action(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function scratchAsync(action) {
  const dir = mkdtempSync(join(tmpdir(), "blood-anything-"));
  try {
    return await action(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function run(
  command,
  args,
  { cwd, input, timeout = 30000, env, quiet = false } = {},
) {
  const child = spawnSync(command, args, {
    env,
    cwd,
    input,
    timeout,
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
  if (child.error) {
    if (child.error.code === "ENOENT")
      throw new Error(command + " not found on PATH");
    if (child.error.code === "ETIMEDOUT")
      throw new Error(command + " timed out");
    throw child.error;
  }
  if (child.status !== 0) {
    const detail = Buffer.concat([child.stdout, child.stderr])
      .toString()
      .trim()
      .slice(-2500);
    throw new Error(
      command +
        " exited " +
        (child.signal ?? child.status) +
        (detail ? ": " + detail : ""),
      {
        cause: {
          status: child.status,
          stdout: child.stdout,
          stderr: child.stderr,
        },
      },
    );
  }
  if (quiet && child.stderr.length)
    throw new Error(
      "unexpected stderr from the observed function: " +
        child.stderr.toString().trim().slice(0, 500),
    );
  return child.stdout;
}
