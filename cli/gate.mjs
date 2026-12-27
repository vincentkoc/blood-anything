import { requireCleanRecheck } from "./recheck.mjs";
import { checkShadow } from "./incidents.mjs";
import { verifier, currentVerifier } from "./verifier.mjs";
import {
  includeRegressions,
  retain,
  verifyRegressions,
} from "./regressions.mjs";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { existsSync, mkdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import {
  ensure,
  readJson,
  save,
  scratch,
  write,
  version,
  requireExecutable,
} from "./system.mjs";
import { inputDigest, inputs, results } from "./contract.mjs";
import { fileHash, load, locked } from "./workspace.mjs";
import {
  compare,
  compareProperties,
  original,
  required,
  unchanged,
} from "./compare.mjs";
import { inspectFile } from "./plan.mjs";
import { probes, settings } from "./probes.mjs";
import { compilePort, PortTrap, replay } from "./native.mjs";

export const probeFlags = {
  seed: {
    type: "string",
    description: "Use a reproducible seed (random by default)",
  },
  count: {
    type: "string",
    description: "Maximum new calls in each group (default 50, range 1–1000)",
  },
};

export async function planProbes(target, options) {
  const info = await inspectFile(
    target.source,
    target.function,
    target.types.join(",") + "->" + target.result,
  );
  ensure(
    info.sha256 === target.sha256,
    "source changed while selecting probes",
  );
  return includeRegressions(
    target,
    probes(target.rows, options, info.hints, target.int_range, [], target),
  );
}

export function repeatOrder(calls) {
  // A reverse pass plus repeated endpoints detects counters and stateful caches
  // even for a single recorded case. These calls never inflate coverage.
  return [
    calls.length - 1,
    ...Array.from({ length: calls.length }, (_, i) => calls.length - 1 - i),
    0,
  ];
}

export function stable(evaluate, calls, values, side) {
  const order = repeatOrder(calls);
  const repeated = evaluate(order.map((i) => calls[i]));
  ensure(
    isDeepStrictEqual(
      repeated,
      order.map((i) => values[i]),
    ),
    side + " is order-dependent or non-repeatable",
  );
}

export function compileAndRun(
  target,
  calls,
  tests = true,
  captureTrap = false,
) {
  return scratch((tmp) => {
    const { path, binary, ...build } = compilePort(tmp, target, tests);
    const run = (rows) => replay(path, rows, target.result);
    let actual, trap;
    try {
      actual = run(calls);
    } catch (error) {
      if (!captureTrap || !(error instanceof PortTrap)) throw error;
      actual = error.completed;
      trap = error.detail;
    }
    if (!trap) stable(run, calls, actual, "native port");
    ensure(
      fileHash(path) === build.binary_sha256,
      "runner changed during replay",
    );
    return { binary, actual, build, trap };
  });
}

export async function trial(target, options) {
  required(target);
  await unchanged(target);
  const { calls, ...plan } = await planProbes(target, options);
  const expected = original(target, calls, stable);
  verifyRegressions(target, calls, expected);
  const { binary, actual, build, trap } = compileAndRun(
    target,
    calls,
    true,
    true,
  );
  const attempted = trap ? actual.length + 1 : calls.length;
  let remaining = attempted;
  const groups = Object.fromEntries(
    Object.entries(plan.groups).map(([group, size]) => {
      const count = Math.min(remaining, size);
      remaining -= count;
      return [group, count];
    }),
  );
  const attemptedCalls = calls.slice(0, attempted);
  const comparison = compare(
    attemptedCalls,
    expected.slice(0, attempted),
    actual,
    groups,
    target.result,
    trap,
  );
  const first_violation = trap
    ? null
    : await compareProperties(target, calls, expected, actual);
  if (first_violation) comparison.status = "FAIL";
  await unchanged(target);
  return {
    report: {
      ...plan,
      ...comparison,
      ...target.hashes,
      int_range: target.int_range,
      runtime: target.runtime,
      compiler: build.compiler,
      binary_sha256: build.binary_sha256,
      probes_sha256: inputDigest(calls),
      answers_sha256: inputDigest(expected),
      properties: Object.keys(target.properties ?? {}),
      native_tests: build.testCount > 0,
      native_test_count: build.testCount,
      ...(trap
        ? {
            unrun: calls.length - attempted,
            distinct: new Set(attemptedCalls.map((row) => JSON.stringify(row)))
              .size,
          }
        : {}),
      repeatable: trap ? null : true,
      first_violation,
      warnings: target.snapshot.warnings,
    },
    binary,
    calls,
    expected,
  };
}

export function gate(dir, flags = {}) {
  return locked(dir, async () => {
    const destination = join(dir, "gate.json");
    const start = {
      schema: 1,
      mode: "gate",
      gate_id: randomUUID(),
      tool_version: version,
    };
    save(destination, { ...start, status: "RUNNING" });
    try {
      start.verifier_id = verifier().verifier_id;
      const target = load(dir);
      checkShadow(dir, target.hashes.port_sha256);
      const options = settings({
        ...flags,
        count: flags.count ?? Math.max(50, target.baseline.min_count),
      });
      Object.assign(start, {
        seed: options.seed,
        requested_per_group: options.count,
      });
      ensure(
        options.count >= target.baseline.min_count,
        "previous approval requires at least " +
          target.baseline.min_count +
          " probes per group",
      );
      const { report, binary, calls, expected } = await trial(target, options);
      ensure(
        report.native_test_count >= target.baseline.min_native_tests,
        "previous approval requires at least " +
          target.baseline.min_native_tests +
          " native tests",
      );
      const receipt = { ...start, ...report };
      if (report.status === "FAIL") {
        retain(target, report, calls, expected);
        receipt.baseline_sha256 = fileHash(join(dir, "baseline.json"));
      }
      if (report.status === "PASS") {
        const baseline = {
          ...target.baseline,
          min_count: options.count,
          min_native_tests: report.native_test_count,
          native_tests_required: target.tests !== null,
        };
        save(join(dir, "baseline.json"), baseline);
        receipt.baseline_sha256 = fileHash(join(dir, "baseline.json"));
        const runtime = join(dir, ".blood");
        if (!existsSync(runtime)) mkdirSync(runtime, { mode: 0o700 });
        ensure(lstatSync(runtime).isDirectory(), "invalid runner directory");
        write(join(runtime, "runner"), binary, 0o700);
        save(join(runtime, "probes.json"), { calls, expected });
      }
      save(destination, receipt);
      if (report.status === "PASS")
        save(join(dir, ".blood", "approval.json"), {
          gate_id: start.gate_id,
          receipt_sha256: fileHash(destination),
        });
      return receipt;
    } catch (error) {
      save(destination, { ...start, status: "ERROR", error: error.message });
      throw error;
    }
  });
}

// The historical sample carries no execution authority. Only approved() checks
// the live source, verifier, active challenges and exact runner before delivery.
export function sealedObservations(target) {
  const { dir } = target;
  const destination = join(dir, "gate.json");
  const report = readJson(destination);
  ensure(
    report.status === "PASS" &&
      report.schema === 1 &&
      report.mode === "gate" &&
      report.gate_id &&
      report.total > 0 &&
      report.total === report.matched &&
      report.repeatable === true &&
      !report.first_violation &&
      !report.first_mismatch,
    "latest gate has not passed",
  );
  const runtime = join(dir, ".blood");
  const proof = readJson(join(runtime, "approval.json"));
  ensure(
    proof.gate_id === report.gate_id &&
      proof.receipt_sha256 === fileHash(destination),
    "gate receipt changed after approval",
  );
  for (const [key, hash] of Object.entries(target.hashes)) {
    ensure(report[key] === hash, key + " changed since approval; run gate");
  }
  const { calls, expected } = readJson(join(runtime, "probes.json"));
  inputs(calls, target.meta, target.meta.int_range);
  results(expected, calls.length, target.meta.result);
  ensure(
    calls.length === report.total &&
      inputDigest(calls) === report.probes_sha256 &&
      inputDigest(expected) === report.answers_sha256 &&
      isDeepStrictEqual(calls.slice(0, target.rows.length), target.rows) &&
      isDeepStrictEqual(
        expected.slice(0, target.rows.length),
        target.meta.expected,
      ),
    "approved probes or answers changed",
  );
  ensure(
    proof.receipt_sha256 === fileHash(destination),
    "gate changed while reading evidence",
  );
  return { report, calls, expected, proof };
}

export function approved(dir) {
  ensure(!existsSync(join(dir, ".writer")), "workspace has a writer");
  const target = load(dir);
  required(target);
  const { report, calls, expected, proof } = sealedObservations(target);
  const runtime = join(dir, ".blood");
  const destination = join(dir, "gate.json");
  requireCleanRecheck(proof);
  currentVerifier(report);
  checkShadow(dir, report.port_sha256);
  const challengeFile = join(dir, "challenge.json");
  if (existsSync(challengeFile)) {
    const extra = readJson(challengeFile);
    ensure(
      extra.gate_id !== report.gate_id || extra.status === "PASS",
      "failed or incomplete challenge; run gate again",
    );
  }
  const path = join(runtime, "runner");
  requireExecutable(path);
  ensure(fileHash(path) === report.binary_sha256, "approved runner changed");
  ensure(
    !existsSync(join(dir, ".writer")) &&
      isDeepStrictEqual(readJson(join(runtime, "approval.json")), proof) &&
      proof.receipt_sha256 === fileHash(destination),
    "gate changed during approval check",
  );
  return { target, report, path, calls, expected };
}

export const gateCommands = {
  gate: [
    "DIR",
    "Compile, test, repeat and compare recorded, fresh and nearby inputs",
    probeFlags,
    ([dir], flags) => gate(dir, flags),
  ],
};
