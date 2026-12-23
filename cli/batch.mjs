import { lstatSync } from "node:fs";
import { unchanged } from "./compare.mjs";
import { join } from "node:path";
import { readManifest, preview } from "./manifest.mjs";
import { locked, objectHash, fileHash, load } from "./workspace.mjs";
import { newDirectory, ensure, save, readJson } from "./system.mjs";
import { sourceSnapshot } from "./dependencies.mjs";
import { convert } from "./convert.mjs";
import { approved, gate } from "./gate.mjs";
import { settings, rangeFlag } from "./probes.mjs";

export function pin(manifest) {
  return {
    schema: 1,
    manifest_sha256: manifest.manifest_sha256,
    units: manifest.units.map((unit) => ({
      id: unit.id,
      inputs_sha256: objectHash(unit),
      ...settings(unit.flags),
    })),
  };
}

export async function current(unit) {
  if (unit.workload_snapshot_sha256)
    ensure(
      objectHash(await sourceSnapshot(unit.flags["from-tests"])) ===
        unit.workload_snapshot_sha256,
      "workload dependencies changed since batch review",
    );
  ensure(
    objectHash(await sourceSnapshot(unit.source)) === unit.snapshot_sha256,
    "dependencies changed since batch review",
  );
  for (const [key, hash] of Object.entries(unit.hashes)) {
    const file =
      key === "source" ? unit.source : unit.flags[key.replace("_", "-")];
    ensure(fileHash(file) === hash, key + " changed since batch review");
  }
}

function summary(receipt) {
  const {
    status,
    seed,
    gate_id,
    matched,
    total,
    first_mismatch,
    first_violation,
  } = receipt;
  return {
    status,
    seed,
    gate_id,
    matched,
    total,
    failed_group: first_mismatch?.group,
    failed_rule: first_violation?.property,
  };
}

function resumePlan(manifest, root) {
  const plan = readJson(join(root, "manifest.lock.json"));
  const prior = readJson(join(root, "batch.json"));
  ensure(prior.lock_sha256 === objectHash(plan), "batch lock changed");
  ensure(
    plan.schema === 1 &&
      plan.manifest_sha256 === manifest.manifest_sha256 &&
      plan.units.length === manifest.units.length &&
      plan.units.every(
        (u, i) =>
          u.inputs_sha256 === objectHash(manifest.units[i]) &&
          u.id === manifest.units[i].id,
      ),
    "batch inputs changed; review and use a new destination",
  );
  ensure(
    Array.isArray(prior.units) &&
      prior.units.length === plan.units.length &&
      prior.units.every(
        (item, i) =>
          item.id === plan.units[i].id && item.seed === plan.units[i].seed,
      ),
    "incomplete or inconsistent batch history",
  );
  return { plan, prior };
}

async function runUnit(unit, dir, options, previous) {
  const existing = lstatSync(dir, { throwIfNoEntry: false });
  if (existing) {
    ensure(
      previous && existing.isDirectory(),
      "unexpected existing unit directory",
    );
    const target = load(dir);
    ensure(
      target.batch_input_sha256 === options.inputs_sha256,
      "unit no longer belongs to this batch",
    );
    await unchanged(target);
    let prior;
    try {
      prior = approved(dir).report;
    } catch {
      /* A stale or failed gate must be rechecked. */
    }
    if (
      prior &&
      prior.seed === options.seed &&
      prior.requested_per_group >= options.count
    )
      return { ...summary(prior), action: "reused" };
    const fixed = await gate(dir, {
      seed: options.seed,
      count: Math.max(target.baseline.min_count, options.count),
    });
    return { ...summary(fixed), action: "rechecked" };
  }
  ensure(
    !previous || (previous.status === "PENDING" && !previous.started),
    "missing recorded unit; refusing to recreate its baseline",
  );
  const result = await convert(
    [unit.source, unit.name, dir],
    {
      ...unit.flags,
      seed: options.seed,
      count: options.count,
    },
    options.inputs_sha256,
  );
  return { ...summary(result), action: "converted" };
}

export async function batch([file, root], flags = {}) {
  const manifest = await readManifest(file);
  ensure(!(flags["dry-run"] && flags.resume), "choose --dry-run or --resume");
  if (flags["dry-run"]) return preview(manifest);
  ensure(root, "batch execution requires a new output directory");
  if (flags.resume)
    ensure(
      lstatSync(root).isDirectory(),
      "expected an existing batch directory",
    );
  else newDirectory(root);
  return locked(root, async () => {
    const { plan, prior } = flags.resume
      ? resumePlan(manifest, root)
      : { plan: pin(manifest) };
    if (!prior) save(join(root, "manifest.lock.json"), plan);
    const path = join(root, "batch.json");
    const report = {
      schema: 1,
      status: "RUNNING",
      manifest_sha256: plan.manifest_sha256,
      lock_sha256: objectHash(plan),
      units: plan.units.map((unit, i) => ({
        started: Boolean(prior?.units[i].started),
        id: unit.id,
        int_range: rangeFlag(manifest.units[i].flags["int-range"]),
        status: "PENDING",
        seed: unit.seed,
      })),
    };
    save(path, report);
    for (const [i, unit] of manifest.units.entries()) {
      const dir = join(root, unit.id);
      const item = report.units[i];
      try {
        item.status = "RUNNING";
        item.started = true;
        save(path, report);
        await current(unit);
        Object.assign(
          item,
          await runUnit(unit, dir, plan.units[i], prior?.units[i]),
        );
        await current(unit);
        if (item.status === "PASS")
          ensure(
            approved(dir).report.gate_id === item.gate_id,
            "approval changed during batch",
          );
      } catch (e) {
        Object.assign(item, { status: "ERROR", error: e.message });
      }
      save(path, report);
    }
    ensure(
      fileHash(file) === plan.manifest_sha256,
      "manifest changed during conversion",
    );
    for (const [i, item] of report.units.entries()) {
      if (item.status !== "PASS") continue;
      try {
        await current(manifest.units[i]);
        ensure(
          approved(join(root, item.id)).report.gate_id === item.gate_id,
          "gate changed during batch",
        );
      } catch (e) {
        Object.assign(item, { status: "ERROR", error: e.message });
      }
    }
    report.passed = report.units.filter((u) => u.status === "PASS").length;
    report.status = report.passed === report.units.length ? "PASS" : "FAIL";
    save(path, report);
    return report;
  });
}

export const batchCommands = {
  batch: [
    "MANIFEST [NEW_DIR]",
    "Convert only the trusted units named in a manifest",
    {
      resume: {
        type: "boolean",
        description:
          "Reuse prior gates and recheck repaired implementations under the original lock",
      },
      "dry-run": {
        type: "boolean",
        description:
          "Validate all entries without loading sources or writing files",
      },
    },
    batch,
  ],
};
