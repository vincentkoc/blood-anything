import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { approved, stable, probeFlags } from "./gate.mjs";
import { probes } from "./probes.mjs";
import { inputs, inputDigest } from "./contract.mjs";
import { fileHash, locked, readRows } from "./workspace.mjs";
import { replay } from "./native.mjs";
import { retain } from "./regressions.mjs";
import { original, compare, compareProperties, unchanged } from "./compare.mjs";
import { ensure, save, readJson } from "./system.mjs";

export async function extraTrial(approval, rows, plan) {
  const { target, path, report } = approval;
  await unchanged(target);
  const calls = [...(plan ? approval.calls : target.rows), ...rows];
  const expected = original(target, calls, stable);
  if (plan)
    ensure(
      isDeepStrictEqual(
        expected.slice(0, approval.calls.length),
        approval.expected,
      ),
      "original answers differ from the approved probes",
    );
  const execute = (more) => replay(path, more, target.result);
  const actual = execute(calls);
  stable(execute, calls, actual, "native port");
  const comparison = compare(
    calls,
    expected,
    actual,
    plan
      ? {
          recorded: target.rows.length,
          replayed: approval.calls.length - target.rows.length,
          fresh: plan.groups.fresh,
          near: plan.groups.near,
        }
      : { recorded: target.rows.length, challenge: rows.length },
    target.result,
  );
  const first_violation = await compareProperties(
    target,
    calls,
    expected,
    actual,
  );
  if (first_violation) comparison.status = "FAIL";
  await unchanged(target);
  ensure(
    fileHash(path) === report.binary_sha256,
    "runner changed during challenge",
  );
  return { comparison: { ...comparison, first_violation }, calls, expected };
}

export function challenge(dir, rows, afterPass) {
  return runChallenge(approved(dir), rows, afterPass);
}

export function fuzz([dir], flags = {}) {
  const approval = approved(dir);
  const { target, report } = approval;
  const plan = probes(target.rows, flags, [], target.int_range, approval.calls);
  const rows = plan.calls.slice(target.rows.length);
  if (!rows.length)
    return {
      schema: 1,
      mode: "fuzz",
      int_range: target.int_range,
      status: "EXHAUSTED",
      gate_id: report.gate_id,
      distinct: plan.distinct,
      domain_size: plan.domain_size,
      added: 0,
    };
  return runChallenge(approval, rows, undefined, plan);
}

function runChallenge(approval, rows, afterPass, plan) {
  const { target, report } = approval;
  const dir = target.dir;
  inputs(rows, target, target.int_range);
  return locked(dir, async () => {
    const path = join(dir, "challenge.json"),
      gateFile = join(dir, "gate.json");
    const start = {
      schema: 1,
      mode: plan ? "fuzz" : "challenge",
      int_range: target.int_range,
      gate_id: report.gate_id,
      verifier_id: report.verifier_id,
      inputs_sha256: inputDigest(rows),
      seed: plan?.seed ?? report.seed,
      requested_per_group:
        plan?.requested_per_group ?? report.requested_per_group,
      ...(plan
        ? {
            added: rows.length,
            previous_distinct: report.distinct,
            distinct: plan.distinct,
            domain_size: plan.domain_size,
          }
        : {}),
    };
    ensure(
      isDeepStrictEqual(readJson(gateFile), report),
      "gate changed before challenge",
    );
    save(path, { ...start, status: "RUNNING" });
    try {
      const { comparison, calls, expected } = await extraTrial(
        approval,
        rows,
        plan,
      );
      ensure(
        isDeepStrictEqual(readJson(gateFile), report),
        "gate changed during challenge",
      );
      if (comparison.status === "PASS" && afterPass) {
        await afterPass(approval, expected.slice(target.rows.length));
        await unchanged(target);
        ensure(
          fileHash(approval.path) === report.binary_sha256 &&
            isDeepStrictEqual(readJson(gateFile), report),
          "native approval changed during measurement",
        );
      }
      const receipt = { ...start, ...comparison };
      if (comparison.status !== "PASS") {
        retain(target, comparison, calls, expected);
        save(gateFile, {
          ...receipt,
          ...target.hashes,
          baseline_sha256: fileHash(join(dir, "baseline.json")),
        });
      }
      save(path, receipt);
      return receipt;
    } catch (error) {
      const failed = { ...start, status: "ERROR", error: error.message };
      save(gateFile, failed);
      save(path, failed);
      throw error;
    }
  });
}

export const challengeCommands = {
  fuzz: [
    "DIR",
    "Try distinct inputs beyond a passing gate and retain counterexamples",
    probeFlags,
    fuzz,
  ],
  challenge: [
    "DIR CASES",
    "Check additional inputs against an approved runner and retain failures",
    {},
    ([dir, file]) => challenge(dir, readRows(file)),
  ],
};
