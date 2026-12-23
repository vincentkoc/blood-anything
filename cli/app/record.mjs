import { lstatSync, realpathSync } from "node:fs";
import { dirname, resolve, relative, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ensure, readJson, newDirectory, save } from "../system.mjs";
import { fileHash, objectHash } from "../workspace.mjs";
import { sourceSnapshot } from "../dependencies.mjs";
import { languageFor } from "../syntax.mjs";
import { observeHttp, responseNames } from "./http.mjs";
import { observeCli, validate, differences, checkFields } from "./cases.mjs";

async function originals(spec, cwd) {
  const files = [];
  if (spec.kind === "cli") {
    for (const arg of spec.command) {
      if (!languageFor(arg) || arg.startsWith("-")) continue;
      const path = resolve(cwd, arg);
      if (lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
        const snapshot = await sourceSnapshot(path);
        files.push({
          path: relative(cwd, path),
          sha256: objectHash(snapshot),
          warnings: snapshot.warnings,
        });
      }
    }
  }
  return files;
}

export async function observeOriginal(spec, cwd) {
  return spec.kind === "http" ? observeHttp(spec) : observeCli(spec, cwd);
}

export async function recordApp(file, dir) {
  ensure(
    !lstatSync(dir, { throwIfNoEntry: false }),
    "destination already exists",
  );
  const path = realpathSync(file),
    cwd = dirname(path);
  const hash = fileHash(path),
    spec = readJson(path);
  validate(spec);
  const sources = await originals(spec, cwd);
  const expected = await observeOriginal(spec, cwd);
  if (spec.kind === "cli")
    ensure(
      expected.some((row) => row.exit || row.stdout || row.stderr),
      "all cases exited successfully without any observable output; choose a meaningful boundary",
    );
  ensure(
    hash === fileHash(path) &&
      isDeepStrictEqual(await originals(spec, cwd), sources),
    "application inputs changed during capture",
  );
  newDirectory(dir);
  const record = join(dir, "app.json");
  save(record, {
    schema: 1,
    format: "blood-anything/app@1",
    manifest: relative(realpathSync(dir), path),
    sha256: hash,
    sources,
    spec,
    expected,
  });
  save(join(dir, "app-baseline.json"), {
    schema: 1,
    recording_sha256: fileHash(record),
    cases: expected.length,
  });
  return {
    status: "RECORDED",
    kind: spec.kind,
    cases: expected.length,
    directory: dir,
    tracked_sources: sources.length,
  };
}

function bytes(value) {
  return (
    typeof value === "string" &&
    Buffer.from(value, "base64").toString("base64") === value
  );
}

function validateObservation(spec, row) {
  if (spec.kind === "cli") {
    checkFields(row, ["exit", "stdout", "stderr"]);
    ensure(
      Number.isInteger(row.exit) &&
        row.exit >= 0 &&
        row.exit <= 255 &&
        bytes(row.stdout) &&
        bytes(row.stderr),
      "invalid CLI observation",
    );
    return;
  }
  checkFields(row, ["status", "headers", "body"]);
  const names = responseNames(spec);
  checkFields(row.headers, names);
  ensure(
    Number.isInteger(row.status) &&
      row.status >= 100 &&
      row.status <= 999 &&
      bytes(row.body) &&
      names.every(
        (n) =>
          Object.hasOwn(row.headers, n) &&
          Array.isArray(row.headers[n]) &&
          row.headers[n].every((v) => typeof v === "string"),
      ),
    "invalid HTTP observation",
  );
}

export function appSample(dir) {
  const file = join(dir, "app.json");
  const baseline = readJson(join(dir, "app-baseline.json"));
  ensure(
    baseline.schema === 1 && baseline.recording_sha256 === fileHash(file),
    "app recording changed after capture",
  );
  const meta = readJson(file);
  ensure(
    meta.schema === 1 && meta.format === "blood-anything/app@1",
    "expected a Node application recording",
  );
  validate(meta.spec);
  ensure(
    Array.isArray(meta.expected) &&
      meta.expected.length === meta.spec.cases.length &&
      meta.expected.length === baseline.cases,
    "invalid app observations",
  );
  for (const row of meta.expected) validateObservation(meta.spec, row);
  return { ...meta, dir, recording_sha256: baseline.recording_sha256 };
}

export function loadApp(dir) {
  const meta = appSample(dir);
  const path = resolve(realpathSync(dir), meta.manifest);
  ensure(
    fileHash(path) === meta.sha256,
    "application manifest changed; make a new recording",
  );
  return { ...meta, cwd: dirname(path) };
}

export async function sourceCurrent({ spec, cwd, sources }) {
  ensure(
    isDeepStrictEqual(await originals(spec, cwd), sources),
    "original application source changed; record again",
  );
}

export async function compareOriginal(target, strict = false) {
  const { spec, cwd, expected, sources } = target;
  const before = await originals(spec, cwd);
  const changed = !isDeepStrictEqual(before, sources);
  if (strict)
    ensure(!changed, "original application source changed; record again");
  const observed = await observeOriginal(spec, cwd);
  const comparison = differences(expected, observed);
  ensure(
    isDeepStrictEqual(await originals(spec, cwd), before) &&
      loadApp(target.dir).recording_sha256 === target.recording_sha256,
    "application changed during recheck",
  );
  return {
    schema: 1,
    mode: "app-drift",
    kind: spec.kind,
    source_changed: sources.length || before.length ? changed : null,
    ...comparison,
  };
}

export async function checkOriginal(target) {
  const comparison = await compareOriginal(target, true);
  ensure(
    comparison.status === "PASS",
    "original app changed at case " + comparison.first_mismatch?.case,
  );
}
