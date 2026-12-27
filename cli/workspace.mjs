import {
  openSync,
  closeSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  digest,
  ensure,
  readJson,
  write,
  save,
  newDirectory,
} from "./system.mjs";
import {
  inputs,
  results,
  inputDigest,
  samples,
  header,
  restrictedIntegers,
  limits,
} from "./contract.mjs";
import { rangeFlag } from "./probes.mjs";
import { sourceSnapshot, verifyFiles } from "./dependencies.mjs";
import { inspectFile, typesOption } from "./plan.mjs";
import { runtimeVersion, observe, workload } from "./observe.mjs";

export const fileHash = (path) => digest(readFileSync(path));
export const objectHash = (doc) => digest(JSON.stringify(doc));
export const readUtf8 = (path) =>
  new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));

export function readRows(path, contract = null) {
  const allowFloats = Boolean(
    contract?.types?.some((t) => t === "f64" || t === "Map<str, f64>"),
  );
  const rows = JSON.parse(readUtf8(path), (_, value, ctx) => {
    if (typeof value === "number") {
      if (allowFloats) {
        ensure(
          Number.isFinite(value) && !Object.is(value, -0),
          "case data requires finite numbers without negative zero",
        );
      } else {
        ensure(
          /^-?(?:0|[1-9][0-9]*)$/.test(ctx.source),
          "case data requires decimal integers without fractions",
        );
      }
    }
    return value;
  });
  inputs(rows, contract);
  return rows;
}

function acquire(dir) {
  const path = join(dir, ".writer");
  let fd;
  try {
    fd = openSync(path, "wx", 0o600);
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "workspace already has a writer; inspect .writer before retrying",
      );
    throw error;
  }
  function release() {
    closeSync(fd);
    unlinkSync(path);
  }
  try {
    writeFileSync(fd, String(process.pid) + "\n");
  } catch (e) {
    release();
    throw e;
  }
  return release;
}

export async function locked(dir, operation) {
  const release = acquire(dir);
  try {
    return await operation();
  } finally {
    release();
  }
}

export function lockedSync(dir, operation) {
  const release = acquire(dir);
  try {
    return operation();
  } finally {
    release();
  }
}

function guide(meta) {
  return [
    "# Port " + meta.function + " to Blood",
    "",
    "Read the source at " +
      meta.source +
      " and review cases.json. Before recording, add cases on both sides of each branch.",
    ...(restrictedIntegers(meta.int_range)
      ? [
          "Every integer input must stay in the inclusive range " +
            meta.int_range.join("..") +
            ".",
        ]
      : []),
    "Use `blood-anything brief .` to resume. Use `blood-anything record .` only after reviewing the source and fixtures.",
    "",
    "Implement `" +
      header(meta) +
      "` in port.blood. Leave the namespace and main to the generated runner.",
    "Keep the original, recording and requirements unchanged. Avoid I/O, foreign calls and case tables.",
    "Use the installed compiler's `blood-anything toolchain guide std` for signatures. Add port_tests.blood under namespace replay.",
    "",
    "Run `blood-anything diff .` then `blood-anything gate . --json`. Reproduce the failing seed and count before a fresh run.",
    "Compare the approved evidence with `blood-anything confidence .`. Caller routing is a separate decision.",
    "",
  ].join("\n");
}

export async function capture(script, source, name) {
  const before = await sourceSnapshot(script);
  const trace = workload(script, source, name);
  ensure(
    isDeepStrictEqual(await sourceSnapshot(script), before),
    "workload dependencies changed during capture",
  );
  return { ...trace, workload_snapshot: before };
}

export async function prepare(
  [file, name, directory],
  flags = {},
  automatic = false,
  batchInput,
) {
  ensure(
    !lstatSync(directory, { throwIfNoEntry: false }),
    "destination already exists; choose a new directory",
  );
  ensure(!(flags.port && flags.draft), "choose either --draft or --port");
  ensure(
    !(flags.cases && flags["from-tests"]),
    "choose either --cases or --from-tests",
  );
  const source = realpathSync(file);
  let read = await inspectFile(source, name, flags.types);
  const range = rangeFlag(flags["int-range"]);
  const snapshot = await sourceSnapshot(source);
  ensure(
    snapshot.files[relative(dirname(source), source)] === read.sha256,
    "source changed while planning",
  );
  let rows = flags.cases ? readRows(flags.cases, read.shape) : null;
  let trace;
  if (flags["from-tests"]) {
    trace = await capture(flags["from-tests"], source, name);
    rows = trace.rows;
  }
  if (!read.shape && (automatic || flags.infer) && rows) {
    const types = inputs(rows, null, range);
    ensure(types.length === read.arity, "recording arity differs from source");
    const expected = observe(source, name, rows, null, range);
    const result = results(expected, rows.length);
    read = await inspectFile(source, name, types.join(",") + "->" + result);
    if (trace)
      ensure(
        isDeepStrictEqual(trace.expected, expected),
        "workload returned different answers",
      );
    trace = { ...trace, rows, expected };
  }
  const shape = read.shape;
  ensure(
    shape,
    "provide --types for a static bridge or convert with --cases or --from-tests",
  );
  limits(range, shape.types);
  rows ??= samples(shape, range);
  inputs(rows, shape, range);
  let code, translation;
  if (flags.port) {
    code = readUtf8(flags.port);
    translation = "supplied";
  } else if (automatic || flags.draft) {
    ensure(
      read.code,
      read.reason + ". Use bridge without --draft for a hand port.",
    );
    code = read.code;
    translation = "automatic";
  } else {
    code = header(shape) + " {\n    TODO_PORT\n}\n";
    translation = "stub";
  }
  const tests = flags.tests ? readUtf8(flags.tests) : null;
  const rules = flags.props ? readJson(flags.props) : undefined;
  verifyFiles(source, snapshot);
  newDirectory(directory);
  const meta = {
    schema: 1,
    format: "blood-anything/node@1",
    source: relative(realpathSync(directory), source),
    function: name,
    language: read.language,
    sha256: read.sha256,
    ...shape,
    ...(batchInput ? { batch_input_sha256: batchInput } : {}),
    int_range: range,
    snapshot,
    translation,
    ...(rules !== undefined ? { required_properties: rules } : {}),
  };
  write(join(directory, "port.blood"), code);
  write(join(directory, "PORT.md"), guide(meta));
  if (tests !== null) write(join(directory, "port_tests.blood"), tests);
  save(join(directory, "cases.json"), rows);
  save(join(directory, "bridge.json"), meta);
  return {
    trace,
    report: {
      status: "BRIDGED",
      schema: 1,
      directory,
      calls: rows.length,
      signature: header(shape),
      int_range: range,
      translation,
    },
  };
}

function readBridge(dir) {
  const meta = readJson(join(dir, "bridge.json"));
  ensure(
    meta?.schema === 1 && meta.format === "blood-anything/node@1",
    "expected a Node bridge; create a new workspace for a different format",
  );
  limits(meta.int_range, meta.types);
  return { meta, source: resolve(realpathSync(dir), meta.source) };
}

function checkSource({ meta, source }) {
  ensure(
    fileHash(source) === meta.sha256,
    "source changed since bridge; use a new directory",
  );
  verifyFiles(source, meta.snapshot);
}

export function bridgeInfo(dir) {
  const bridge = readBridge(dir);
  checkSource(bridge);
  return bridge;
}

export function storeRecording(dir, meta, previous = {}) {
  const record = join(dir, "record.json");
  save(record, meta);
  save(join(dir, "baseline.json"), {
    schema: 1,
    recording_sha256: fileHash(record),
    bridge_sha256: fileHash(join(dir, "bridge.json")),
    recorded: meta.expected.length,
    min_count: previous.min_count ?? 1,
    regressions: previous.regressions ?? [],
    min_native_tests: previous.min_native_tests ?? 0,
    native_tests_required:
      previous.native_tests_required ||
      existsSync(join(dir, "port_tests.blood")),
  });
}

export async function record(dir, trace) {
  return locked(dir, async () => {
    ensure(
      !existsSync(join(dir, "record.json")) &&
        !existsSync(join(dir, "baseline.json")),
      "already recorded; use a new directory",
    );
    const { meta, source } = bridgeInfo(dir);
    const file = join(dir, "cases.json"),
      bridge = join(dir, "bridge.json");
    const caseHash = fileHash(file),
      bridgeHash = fileHash(bridge);
    if (typeof trace === "string")
      trace = await capture(trace, source, meta.function);
    const rows = trace?.rows ?? readRows(file, meta);
    const runtime = runtimeVersion(meta.language);
    const expected = observe(source, meta.function, rows, meta, meta.int_range);
    if (trace)
      ensure(
        isDeepStrictEqual(expected, trace.expected),
        "observed calls disagree with fresh source answers",
      );
    ensure(
      isDeepStrictEqual(await sourceSnapshot(source), meta.snapshot),
      "source or dependency graph changed during recording",
    );
    const doc = {
      ...meta,
      runtime,
      expected,
      inputs_sha256: inputDigest(rows),
    };
    if (trace?.workload_sha256) {
      ensure(
        fileHash(trace.workload_file) === trace.workload_sha256,
        "workload changed before recording",
      );
      if (trace.workload_snapshot) {
        verifyFiles(trace.workload_file, trace.workload_snapshot);
        doc.workload_snapshot = trace.workload_snapshot;
      }
      doc.workload_sha256 = trace.workload_sha256;
      doc.workload_file = relative(realpathSync(dir), trace.workload_file);
    }
    ensure(
      fileHash(file) === caseHash && fileHash(bridge) === bridgeHash,
      "cases or bridge changed during recording",
    );
    if (trace) save(file, rows);
    ensure(
      isDeepStrictEqual(rows, readRows(file, meta)),
      "cases changed during recording",
    );
    storeRecording(dir, doc);
    return {
      status: "RECORDED",
      schema: 1,
      directory: dir,
      calls: rows.length,
      signature: header(meta),
      int_range: meta.int_range,
      translation: meta.translation,
    };
  });
}

// A historical sample can be compared with another revision even when the
// original and the compiled port are gone. Never use it to authorize execution.
export function recording(dir) {
  const { meta: bridge, source } = readBridge(dir);
  const path = join(dir, "record.json");
  let baseline;
  try {
    baseline = readJson(join(dir, "baseline.json"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    throw new Error(
      "no baseline recorded; run blood-anything record DIR first",
    );
  }
  ensure(
    baseline?.schema === 1 &&
      Number.isInteger(baseline.min_count) &&
      baseline.min_count >= 1 &&
      baseline.min_count <= 1000 &&
      Number.isSafeInteger(baseline.min_native_tests) &&
      baseline.min_native_tests >= 0 &&
      typeof baseline.native_tests_required === "boolean" &&
      baseline.recording_sha256 === fileHash(path) &&
      baseline.bridge_sha256 === fileHash(join(dir, "bridge.json")),
    "recording or bridge changed after capture",
  );
  const meta = readJson(path);
  for (const [key, value] of Object.entries(bridge))
    ensure(
      isDeepStrictEqual(meta[key], value),
      "recording differs from bridge",
    );
  const rows = readRows(join(dir, "cases.json"), meta);
  inputs(rows, meta, meta.int_range);
  ensure(
    rows.length === baseline.recorded &&
      inputDigest(rows) === meta.inputs_sha256,
    "cases changed since recording",
  );
  results(meta.expected, rows.length, meta.result);
  const hashes = {
    source_sha256: meta.sha256,
    recording_sha256: baseline.recording_sha256,
    cases_sha256: meta.inputs_sha256,
    baseline_sha256: fileHash(join(dir, "baseline.json")),
  };
  return { dir, source, rows, hashes, baseline, meta };
}

export function load(dir) {
  const frozen = recording(dir);
  const { meta, source, baseline } = frozen;
  checkSource({ meta, source });
  const directory = realpathSync(dir);
  if (meta.workload_file !== undefined)
    ensure(
      fileHash(resolve(directory, meta.workload_file)) === meta.workload_sha256,
      "workload changed since capture",
    );
  if (meta.workload_snapshot)
    verifyFiles(resolve(directory, meta.workload_file), meta.workload_snapshot);
  const code = readUtf8(join(dir, "port.blood"));
  const testFile = join(dir, "port_tests.blood");
  const tests = existsSync(testFile) ? readUtf8(testFile) : null;
  ensure(
    !baseline.native_tests_required || tests !== null,
    "required native tests were removed",
  );
  const hashes = {
    tests_sha256: tests === null ? null : digest(tests),
    ...frozen.hashes,
    port_sha256: digest(code),
  };
  return { ...meta, ...frozen, code, tests, hashes };
}

export const bridgeFlags = {
  types: typesOption,
  cases: { type: "string", description: "Reviewed JSON argument arrays" },
  "int-range": {
    type: "string",
    description: "Inclusive lower and upper bounds for all integer arguments",
  },
  draft: {
    type: "boolean",
    description: "Generate Blood for supported syntax",
  },
  port: {
    type: "string",
    description: "Start from a supplied Blood implementation",
  },
};
export const captureFlag = {
  type: "string",
  description: "Trusted Python or ESM script that calls the original",
};
export const workspaceCommands = {
  bridge: [
    "SOURCE FUNCTION NEW_DIR",
    "Create a reviewable workspace without loading the original",
    bridgeFlags,
    async (args, flags) => (await prepare(args, flags)).report,
  ],
  record: [
    "DIR [FUNCTION] [CASES] [NEW_DIR]",
    "Capture and pin trusted source behavior",
    { "from-tests": captureFlag, draft: bridgeFlags.draft },
    async (args, flags) => {
      if (args.length === 1 && !flags.draft)
        return record(args[0], flags["from-tests"]);
      ensure(
        args.length === 4 && !flags["from-tests"],
        "use record DIR or record SOURCE FUNCTION CASES NEW_DIR",
      );
      const [source, name, cases, dir] = args;
      const { trace } = await prepare([source, name, dir], {
        cases,
        draft: flags.draft,
        infer: true,
      });
      return record(dir, trace);
    },
  ],
};
