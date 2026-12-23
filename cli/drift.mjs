import { existsSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { compare } from "./compare.mjs";
import { sourceSnapshot } from "./dependencies.mjs";
import { sealedObservations, stable } from "./gate.mjs";
import { withObserver, runtimeVersion } from "./observe.mjs";
import { inspectFile } from "./plan.mjs";
import { regressions, verifyRegressions } from "./regressions.mjs";
import { ensure, readJson } from "./system.mjs";
import { recheck } from "./recheck.mjs";
import { recording, locked } from "./workspace.mjs";

function history(dir) {
  const pinned = recording(dir);
  const file = join(dir, "gate.json");
  const gate = existsSync(file) ? readJson(file) : null;
  const { meta, rows, baseline } = pinned;
  if (gate?.status === "PASS") {
    const { calls, expected, report } = sealedObservations(pinned);
    verifyRegressions({ ...meta, baseline }, calls, expected);
    return {
      pinned,
      calls,
      expected,
      groups: report.groups,
      gate_id: report.gate_id,
    };
  }
  ensure(
    !gate || ["FAIL", "ERROR"].includes(gate.status),
    "incomplete gate evidence",
  );
  const failures = regressions(baseline, meta);
  return {
    pinned,
    calls: rows.concat(failures.map((item) => item.args)),
    expected: [...meta.expected, ...failures.map((item) => item.expected)],
    groups: {
      recorded: rows.length,
      ...(failures.length ? { regression: failures.length } : {}),
    },
    gate_id: null,
  };
}

// Compare only the trusted original. A new source must earn its own approval.
export async function drift([dir], flags = {}) {
  return locked(dir, async () => {
    const inspect = () => compareRevision(dir, flags);
    if (
      flags.source !== undefined &&
      realpathSync(flags.source) !== recording(dir).source
    )
      return inspect();
    return recheck(dir, "function", inspect);
  });
}

async function compareRevision(dir, flags) {
  const sample = history(dir);
  const { pinned, calls, expected, groups, gate_id } = sample;
  const { meta } = pinned;
  const source = realpathSync(flags.source ?? pinned.source);
  const info = await inspectFile(
    source,
    meta.function,
    meta.types.join(",") + "->" + meta.result,
  );
  ensure(
    info.language === meta.language,
    "source language differs from the recording",
  );
  ensure(
    isDeepStrictEqual(meta.rust, info.shape.rust),
    "Rust declaration differs from the recording",
  );
  const before = await sourceSnapshot(source);
  ensure(
    info.sha256 === before.files[basename(source)],
    "source changed during inspection",
  );
  const runtime = runtimeVersion(meta.language);
  const actual = withObserver(
    source,
    meta.function,
    info.shape,
    meta.int_range,
    (batch) => {
      const values = batch(calls);
      stable(batch, calls, values, "original");
      return values;
    },
  );
  ensure(
    realpathSync(flags.source ?? pinned.source) === source &&
      isDeepStrictEqual(await sourceSnapshot(source), before) &&
      runtimeVersion(meta.language) === runtime,
    "source, dependencies or runtime changed during drift check",
  );
  ensure(
    isDeepStrictEqual(history(dir), sample),
    "recorded evidence changed during drift check",
  );
  const changes = [];
  if (source !== pinned.source) changes.push("path");
  if (info.sha256 !== meta.sha256) changes.push("source");
  const helpers = (snapshot, path) =>
    Object.fromEntries(
      Object.entries(snapshot.files).filter(
        ([name]) => name !== basename(path),
      ),
    );
  if (
    !isDeepStrictEqual(
      helpers(before, source),
      helpers(meta.snapshot, pinned.source),
    ) ||
    !isDeepStrictEqual(before.warnings, meta.snapshot.warnings)
  )
    changes.push("dependencies");
  if (runtime !== meta.runtime) changes.push("runtime");
  const result = compare(calls, expected, actual, groups, meta.result);
  const warnings = [
    ...new Set([...meta.snapshot.warnings, ...before.warnings]),
  ];
  if (meta.workload_file)
    warnings.push(
      "Replayed captured calls. The workload itself was not rerun.",
    );
  if (!gate_id)
    warnings.push(
      "No passing gate sample. Only the recording and retained failures were compared.",
    );
  if (changes.length || result.status !== "PASS")
    warnings.push(
      "Review the original and record a new workspace before delivery.",
    );
  return {
    schema: 1,
    mode: "drift",
    int_range: meta.int_range,
    ...result,
    gate_id,
    changes,
    repeatable: true,
    warnings,
  };
}

export const driftCommands = {
  drift: [
    "DIR",
    "Replay a trusted original against its historical answers without rebaselining",
    {
      source: {
        type: "string",
        description: "Another revision of the same source file",
      },
    },
    drift,
  ],
};
