import { lstatSync, realpathSync } from "node:fs";
import { dirname, resolve, relative, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ensure, readJson, newDirectory, save } from "../system.mjs";
import { fileHash, objectHash } from "../workspace.mjs";
import { sourceSnapshot } from "../dependencies.mjs";
import { languageFor } from "../syntax.mjs";
import { observeHttp } from "./http.mjs";
import { observeCli, validate, differences } from "./cases.mjs";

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

export function loadApp(dir) {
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
  const path = resolve(dir, meta.manifest);
  ensure(
    fileHash(path) === meta.sha256,
    "application manifest changed; make a new recording",
  );
  return {
    ...meta,
    dir,
    cwd: dirname(path),
    recording_sha256: baseline.recording_sha256,
  };
}

export async function sourceCurrent({ spec, cwd, sources }) {
  ensure(
    isDeepStrictEqual(await originals(spec, cwd), sources),
    "original application source changed; record again",
  );
}

export async function checkOriginal(target) {
  const { spec, cwd, expected, sources } = target;
  await sourceCurrent(target);
  const observed = await observeOriginal(spec, cwd);
  const comparison = differences(expected, observed);
  ensure(
    comparison.status === "PASS",
    "original app changed at case " + comparison.first_mismatch?.case,
  );
  ensure(
    isDeepStrictEqual(await originals(spec, cwd), sources),
    "application changed during recheck",
  );
}
