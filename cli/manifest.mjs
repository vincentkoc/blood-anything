import { checkWorkload } from "./workload/runtime.mjs";
import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { ensure, readJson } from "./system.mjs";
import { fileHash, readRows, objectHash } from "./workspace.mjs";
import { sourceSnapshot } from "./dependencies.mjs";
import { inspectFile } from "./plan.mjs";
import { inputs, limits } from "./contract.mjs";
import { settings, rangeFlag } from "./probes.mjs";

const paths = ["source", "cases", "port", "tests", "props", "from_tests"];
const keys = [
  "id",
  "function",
  "types",
  "int_range",
  "seed",
  "count",
  ...paths,
];

function fields(value, names) {
  ensure(
    value && typeof value === "object" && !Array.isArray(value),
    "expected a manifest object",
  );
  for (const key of Object.keys(value))
    ensure(names.includes(key), "unknown manifest field: " + key);
}
function string(value, name) {
  ensure(
    typeof value === "string" && value.trim().length && !value.includes("\0"),
    "expected a nonempty " + name,
  );
  return value;
}

function unit(root, item) {
  fields(item, keys);
  const id = string(item.id, "id");
  ensure(
    /^[a-z][a-z0-9_-]{0,62}$/.test(id),
    "use a lowercase id without path separators",
  );
  const name = string(item.function, "function name");
  const files = {},
    hashes = {};
  for (const key of paths) {
    if (!Object.hasOwn(item, key) && key !== "source") continue;
    const path = string(item[key], key);
    ensure(!isAbsolute(path), "manifest file paths must be relative");
    const file = resolve(root, path);
    ensure(lstatSync(file).isFile(), key + " must name a regular file");
    files[key] = realpathSync(file);
    hashes[key] = fileHash(files[key]);
  }
  ensure(!(files.cases && files.from_tests), "choose cases or from_tests");
  for (const key of ["seed", "count"])
    if (Object.hasOwn(item, key))
      ensure(Number.isSafeInteger(item[key]), key + " must be a JSON integer");
  const { count } = settings({ seed: item.seed ?? 0, count: item.count });
  const flags = { count };
  if (item.seed !== undefined) flags.seed = item.seed;
  if (item.types !== undefined) flags.types = string(item.types, "types");
  if (item.int_range !== undefined) {
    ensure(Array.isArray(item.int_range), "int_range requires a pair");
    flags["int-range"] = limits(item.int_range).join("..");
  }
  for (const [key, file] of Object.entries(files))
    if (key !== "source") flags[key.replace("_", "-")] = file;
  return { id, name, source: files.source, hashes, flags };
}

export async function readManifest(file) {
  const root = dirname(realpathSync(file));
  const digest = fileHash(file);
  const manifest = readJson(file);
  fields(manifest, ["schema", "units"]);
  ensure(
    manifest.schema === 1 &&
      Array.isArray(manifest.units) &&
      manifest.units.length > 0 &&
      manifest.units.length <= 256,
    "expected schema 1 and between 1 and 256 units",
  );
  const ids = new Set();
  const units = [];
  for (const entry of manifest.units) {
    const spec = unit(root, entry);
    const { id, source, name, flags } = spec;
    ensure(!ids.has(id), "duplicate unit id: " + id);
    ids.add(id);
    const plan = await inspectFile(source, name, flags.types);
    if (flags.cases) {
      const rows = readRows(flags.cases);
      const types = inputs(rows, plan.shape, entry.int_range);
      ensure(types.length === plan.arity, "wrong case arity for " + id);
    }
    const workload = flags["from-tests"];
    if (workload) checkWorkload(workload, source);
    if (flags.props) readJson(flags.props);
    ensure(
      plan.shape || flags.cases || flags["from-tests"],
      "missing signature or observations for " + id,
    );
    if (plan.shape) limits(entry.int_range, plan.shape.types);
    const snapshot = await sourceSnapshot(source);
    ensure(plan.sha256 === spec.hashes.source, "source changed while planning");
    units.push({
      ...spec,
      language: plan.language,
      decision: flags.port ? "supplied" : plan.decision,
      snapshot_sha256: objectHash(snapshot),
      ...(workload
        ? {
            workload_snapshot_sha256: objectHash(
              await sourceSnapshot(workload),
            ),
          }
        : {}),
      warnings: snapshot.warnings,
    });
  }
  ensure(fileHash(file) === digest, "manifest changed during planning");
  return { schema: 1, manifest_sha256: digest, units };
}

export function preview(manifest) {
  return {
    status: "PREVIEW",
    schema: 1,
    manifest_sha256: manifest.manifest_sha256,
    units: manifest.units.map(
      ({ id, language, name, decision, warnings, flags }) => ({
        int_range: rangeFlag(flags["int-range"]),
        id,
        language,
        function: name,
        decision,
        warnings,
      }),
    ),
  };
}
