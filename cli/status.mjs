import { routeStatus } from "./route.mjs";
import { js } from "./syntax.mjs";
import { existsSync, readdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { header } from "./contract.mjs";
import { bridgeInfo, load, objectHash } from "./workspace.mjs";
import { readJson, ensure } from "./system.mjs";
import { approved } from "./gate.mjs";
import { coverage } from "./confidence.mjs";

export function brief(dir) {
  const has = (file) => existsSync(join(dir, file));
  const next = (command, ...args) => [
    "blood-anything",
    command,
    dir,
    ...args,
    "--json",
  ];
  const base = { status: "OK", directory: dir };
  ensure(
    lstatSync(dir).isDirectory() && (has("bridge.json") || has("record.json")),
    "expected a Blood port directory",
  );
  if (has(".writer"))
    return {
      ...base,
      stage: "busy",
      next: null,
      reason: "a writer holds this directory",
    };
  try {
    const { meta } = bridgeInfo(dir);
    Object.assign(base, {
      function: meta.function,
      language: meta.language,
      signature: header(meta),
      int_range: meta.int_range,
      translation: meta.translation,
      ...(js(meta.language) ? { routing: routeStatus(dir) } : {}),
    });
    if (!has("record.json") && !has("baseline.json"))
      return {
        ...base,
        stage: "bridged",
        next: next("record"),
        reason: "review cases and trust the source before recording",
      };
    const target = load(dir);
    Object.assign(base, {
      coverage: coverage(target),
      requirements: {
        count: target.baseline.min_count,
        native_tests: target.baseline.min_native_tests,
        properties: Object.keys(
          target.properties ?? target.required_properties ?? {},
        ),
      },
    });
    if (target.required_properties !== undefined && !target.properties)
      return {
        ...base,
        stage: "needs_properties",
        next: null,
        reason:
          "check the requested rules and freeze the original property file with props",
      };
    if (/\bTODO_PORT\b/.test(target.code))
      return {
        ...base,
        stage: "implement",
        next: next("diff"),
        reason: "implement the required signature in port.blood first",
      };
    if (!has("gate.json"))
      return { ...base, stage: "recorded", next: next("gate") };
    const receipt = readJson(join(dir, "gate.json"));
    const reproduce =
      Number.isSafeInteger(receipt.seed) &&
      Number.isInteger(receipt.requested_per_group) &&
      receipt.requested_per_group >= target.baseline.min_count
        ? next(
            "gate",
            "--seed",
            String(receipt.seed),
            "--count",
            String(receipt.requested_per_group),
          )
        : next("gate");
    if (receipt.status === "RUNNING")
      return {
        ...base,
        stage: "interrupted",
        next: reproduce,
        reason: "incomplete gate with no active writer",
      };
    if (receipt.status === "ERROR" || receipt.status === "FAIL")
      return {
        ...base,
        stage: "repair",
        next: reproduce,
        reason: receipt.error ?? "inspect the counterexample in gate.json",
      };
    try {
      const { report } = approved(dir);
      return {
        ...base,
        stage: "passed",
        next: next("confidence"),
        total: report.total,
        gate_id: report.gate_id,
      };
    } catch (e) {
      return { ...base, stage: "stale", next: reproduce, reason: e.message };
    }
  } catch (e) {
    return { ...base, stage: "blocked", next: null, reason: e.message };
  }
}

export function status(root) {
  ensure(lstatSync(root).isDirectory(), "expected a workspace or its parent");
  const isPort = (path) =>
    ["bridge.json", "record.json"].some((n) => existsSync(join(path, n)));
  const dirs = isPort(root)
    ? [root]
    : readdirSync(root, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => join(root, e.name))
        .filter(isPort)
        .sort();
  const units = dirs.map(brief);
  if (
    existsSync(join(root, "manifest.lock.json")) ||
    existsSync(join(root, "batch.json"))
  ) {
    const plan = readJson(join(root, "manifest.lock.json")),
      report = readJson(join(root, "batch.json"));
    ensure(objectHash(plan) === report.lock_sha256, "batch lock changed");
    const byDirectory = new Map(units.map((item) => [item.directory, item]));
    for (const entry of plan.units) {
      const directory = join(root, entry.id),
        item = byDirectory.get(directory);
      if (!item) units.push({ directory, stage: "missing", next: null });
      else if (
        item.stage === "passed" &&
        load(directory).batch_input_sha256 !== entry.inputs_sha256
      ) {
        Object.assign(item, {
          stage: "blocked",
          next: null,
          reason: "workspace changed owners",
        });
      }
    }
    if (existsSync(join(root, ".writer")))
      units.push({ directory: root, stage: "busy", next: null });
  }
  const counts = {};
  for (const unit of units) counts[unit.stage] = (counts[unit.stage] ?? 0) + 1;
  return {
    status:
      units.length && units.every((u) => u.stage === "passed") ? "OK" : "FAIL",
    units,
    counts,
  };
}

export const statusCommands = {
  brief: [
    "DIR",
    "Resume a port with a suggested command and baseline requirements",
    {},
    ([dir]) => brief(dir),
  ],
  status: [
    "[ROOT]",
    "Summarize workspaces without loading or building sources",
    {},
    ([root = ".ports"]) => status(root),
  ],
};
