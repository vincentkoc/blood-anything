import { clientNames, clientPin, replayClient } from "./portable-client.mjs";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { approved, compileAndRun } from "./gate.mjs";
import { load, readUtf8 } from "./workspace.mjs";
import { required, compare, compareProperties, unchanged } from "./compare.mjs";
import {
  inputs,
  results,
  rangeNotice,
  restrictedIntegers,
} from "./contract.mjs";
import { verifyRegressions, regressions } from "./regressions.mjs";
import { evaluate, validateRules } from "./properties.mjs";
import { saveNew } from "./junit.mjs";
import { ensure, digest } from "./system.mjs";
import { outcome } from "./outcomes.mjs";

const hash = (value) =>
  typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const scalar = (t) => ["str", "i64", "bool"].includes(t);

const encode = (doc) => Buffer.from(JSON.stringify(doc) + "\n");

function validate(doc) {
  ensure(
    doc?.schema === 1 &&
      doc.format === "blood-anything/replay" &&
      ["recording", "gate"].includes(doc.scope) &&
      hash(doc.recording_sha256) &&
      hash(doc.source_sha256),
    "invalid replay contract",
  );
  ensure(
    Array.isArray(doc.types) &&
      doc.types.length &&
      doc.types.every(scalar) &&
      typeof doc.result === "string" &&
      (scalar(doc.result) || outcome(doc.result)),
    "invalid replay signature",
  );
  ensure(
    (doc.tests === null || typeof doc.tests === "string") &&
      Number.isSafeInteger(doc.min_native_tests) &&
      doc.min_native_tests >= 0 &&
      (!doc.min_native_tests || doc.tests !== null),
    "invalid replay test requirement",
  );
  const names = clientNames(doc.result);
  ensure(
    doc.scope === "gate"
      ? doc.client &&
          Object.keys(doc.client).length === names.length &&
          names.every((name) => hash(doc.client[name]))
      : doc.client === undefined,
    "invalid replay client pins",
  );
  if (doc.properties !== undefined) validateRules(doc.properties);
  inputs(doc.calls, doc, doc.int_range);
  results(doc.expected, doc.calls.length, doc.result);
  const allowed =
    doc.scope === "gate"
      ? ["recorded", "fresh", "near", "regression"]
      : ["recorded", "regression"];
  const keys = Object.keys(doc.groups ?? {});
  ensure(
    keys[0] === "recorded" &&
      doc.groups.recorded > 0 &&
      isDeepStrictEqual(
        keys,
        allowed.filter((name) => keys.includes(name)),
      ) &&
      (doc.scope !== "gate" ||
        (keys.includes("fresh") && keys.includes("near"))),
    "invalid replay groups",
  );
  let size = 0;
  for (const name of keys) {
    const count = doc.groups[name];
    ensure(
      Number.isSafeInteger(count) && count >= 0,
      "invalid replay group size",
    );
    size += count;
  }
  ensure(size === doc.calls.length, "incomplete contract sample");
  return doc;
}

function summary(doc, sha256) {
  return {
    schema: 1,
    mode: "contract",
    scope: doc.scope,
    sha256,
    approval: false,
    client_pinned: Boolean(doc.client),
    int_range: doc.int_range,
    total: doc.calls.length,
    groups: doc.groups,
    types: doc.types,
    result: doc.result,
    min_native_tests: doc.min_native_tests,
    properties: Object.keys(doc.properties ?? {}).length,
  };
}

// A recording can be saved before implementing port.blood. An existing gate
// must still be current so a failed challenge cannot be silently dropped.
function sample(dir) {
  ensure(!existsSync(join(dir, ".writer")), "workspace has a writer");
  if (existsSync(join(dir, "gate.json"))) {
    const { target, report, calls, expected } = approved(dir);
    verifyRegressions(target, calls, expected);
    return {
      target,
      scope: "gate",
      groups: report.groups,
      calls,
      expected,
      gate_id: report.gate_id,
      client: clientPin({ target, report }),
    };
  }
  ensure(
    !existsSync(join(dir, ".blood", "approval.json")),
    "missing gate for previous approval",
  );
  const target = load(dir);
  required(target);
  const extra = regressions(target.baseline, target);
  return {
    target,
    scope: "recording",
    groups: {
      recorded: target.rows.length,
      ...(extra.length ? { regression: extra.length } : {}),
    },
    calls: [...target.rows, ...extra.map((item) => item.args)],
    expected: [...target.expected, ...extra.map((item) => item.expected)],
  };
}

// A digest identifies the sample. The checking job chooses its own requirements.
function checkPolicy(doc, flags) {
  if (flags["require-gate"])
    ensure(doc.scope === "gate", "a sample from a passing gate is required");
  if (flags["require-full-range"])
    ensure(
      !restrictedIntegers(doc.int_range),
      "restricted integer inputs are not allowed by this job",
    );
  return doc;
}

export async function saveContract(dir, file, flags = {}) {
  const { target, scope, groups, calls, expected, gate_id, client } =
    sample(dir);
  await unchanged(target);
  const doc = validate({
    schema: 1,
    format: "blood-anything/replay",
    scope,
    client,
    source_sha256: target.hashes.source_sha256,
    recording_sha256: target.hashes.recording_sha256,
    types: target.types,
    result: target.result,
    int_range: target.int_range,
    tests: target.tests,
    min_native_tests: target.baseline.min_native_tests,
    properties: target.properties,
    groups,
    calls,
    expected,
  });
  checkPolicy(doc, flags);
  if (doc.properties)
    ensure(
      !(await evaluate(
        doc.properties,
        calls,
        expected,
        "original",
        doc.result,
      )),
      "recorded answers violate a required property",
    );
  await unchanged(target);
  const last = sample(dir);
  ensure(
    last.scope === scope &&
      last.gate_id === gate_id &&
      isDeepStrictEqual(last.client, client) &&
      isDeepStrictEqual(last.target.hashes, target.hashes),
    "workspace changed while saving contract",
  );
  const bytes = encode(doc);
  saveNew(file, bytes);
  return { ...summary(doc, digest(bytes)), status: "SAVED" };
}

export function readContract(file, sha256, flags = {}) {
  ensure(hash(sha256), "provide --sha256 from the trusted source job");
  const bytes = readFileSync(file);
  ensure(
    digest(bytes) === sha256,
    "contract digest differs from the trusted source job",
  );
  let doc;
  try {
    doc = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("invalid replay encoding");
  }
  // Retain the exact wire spelling, including tags and integer tokens.
  ensure(encode(doc).equals(bytes), "noncanonical replay encoding");
  return checkPolicy(validate(doc), flags);
}

export async function checkContract(file, port, sha256, flags = {}) {
  const doc = readContract(file, sha256, flags);
  const code = readUtf8(port);
  const { actual, build } = compileAndRun({ ...doc, code }, doc.calls);
  ensure(
    build.testCount >= doc.min_native_tests,
    "native test count decreased",
  );
  return verdict(doc, sha256, actual, {
    candidate: "port",
    port_sha256: digest(code),
    native_test_count: build.testCount,
    compiler: build.compiler,
  });
}

async function verdict(doc, sha256, actual, details) {
  const result = compare(
    doc.calls,
    doc.expected,
    actual,
    doc.groups,
    doc.result,
  );
  const violation = await compareProperties(
    doc,
    doc.calls,
    doc.expected,
    actual,
  );
  const first = result.first_mismatch;
  return {
    ...summary(doc, sha256),
    status: violation ? "FAIL" : result.status,
    ...details,
    matched: result.matched,
    property_failure: !!violation,
    mismatch: first ? { index: first.index, group: first.group } : null,
  };
}

export async function contract([action, source, dest], flags = {}) {
  if (action === "save") {
    ensure(
      dest && flags.sha256 === undefined,
      "usage: contract save DIR NEW_FILE",
    );
    return saveContract(source, dest, flags);
  }
  if (action === "inspect") {
    ensure(!dest, "usage: contract inspect FILE --sha256 HASH");
    return {
      ...summary(readContract(source, flags.sha256, flags), flags.sha256),
      status: "INSPECTED",
    };
  }
  if (action === "client") {
    ensure(dest, "usage: contract client FILE EXPORT_DIR --sha256 HASH");
    const doc = readContract(source, flags.sha256, flags);
    return verdict(doc, flags.sha256, replayClient(doc, dest), {
      candidate: "client",
      binary_sha256: doc.client.runner,
    });
  }
  ensure(
    action === "check" && dest,
    "usage: contract check FILE PORT --sha256 HASH",
  );
  return checkContract(source, dest, flags.sha256, flags);
}

export const contractCommands = {
  contract: [
    "OPERATION SOURCE [DEST]",
    "Save a private sample (save DIR NEW_FILE), inspect FILE, check FILE PORT or test an export (client FILE DIR)",
    {
      "require-gate": {
        type: "boolean",
        description: "Require a sample saved after a passing gate",
      },
      "require-full-range": {
        type: "boolean",
        description:
          "Reject samples that restrict the signed 32-bit integer domain",
      },
      sha256: {
        type: "string",
        description:
          "Required trusted digest from contract save for inspect, check and client",
      },
    },
    contract,
  ],
};

export function renderContract(report) {
  const lines = [
    "contract " +
      report.status +
      "  " +
      report.scope +
      " sample  " +
      report.total +
      " calls" +
      rangeNotice(report.int_range),
    "SHA-256 " + report.sha256,
  ];
  if (report.status === "SAVED") {
    lines.push(
      "Keep this file private. Pass the digest separately to the checking job.",
    );
  }
  if (report.candidate) {
    lines.push(
      report.candidate +
        " matched " +
        report.matched +
        "/" +
        report.total +
        " calls.",
    );
    if (report.mismatch)
      lines.push(
        "First mismatch in " +
          report.mismatch.group +
          " at sample index " +
          report.mismatch.index +
          ".",
      );
    if (report.property_failure) lines.push("A frozen property failed.");
  }
  lines.push("Offline evidence only. A live gate is required for delivery.");
  return lines.join("\n");
}
