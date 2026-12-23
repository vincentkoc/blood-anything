import { join, relative, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { readJson } from "./system.mjs";
import { project } from "./project.mjs";
import { restrictedIntegers } from "./contract.mjs";
import { status } from "./status.mjs";

const identity = (path, name) => JSON.stringify([path, name]);
function index(root, workspaces) {
  const links = new Map(),
    unmatched = [];
  if (!workspaces) return { links, unmatched };
  for (const unit of status(workspaces).units) {
    try {
      const directory = realpathSync(unit.directory);
      const meta = readJson(join(directory, "bridge.json"));
      const path = relative(root, resolve(directory, meta.source));
      const id = identity(path, meta.function);
      if (!links.has(id)) links.set(id, []);
      links.get(id).push(unit);
    } catch {
      unmatched.push({ directory: unit.directory, stage: unit.stage });
    }
  }
  return { links, unmatched };
}

export async function obligations([root = "."], flags = {}) {
  const report = await project([root]);
  const { links, unmatched } = index(realpathSync(root), flags.workspaces);
  const functions = report.entries.map((entry) => {
    const key = identity(entry.path, entry.name);
    const candidates = links.get(key) ?? [];
    links.delete(key);
    const unit = candidates.length === 1 ? candidates[0] : null;
    return {
      ...entry,
      stage: unit?.stage ?? (candidates.length ? "ambiguous" : "unstarted"),
      directory: unit?.directory ?? null,
      evidence:
        unit?.stage === "passed"
          ? {
              gate_id: unit.gate_id,
              calls: unit.total,
              restricted_integers: restrictedIntegers(unit.int_range),
            }
          : null,
      next: unit?.next ?? null,
      ...(unit?.reason ? { workspace_note: unit.reason } : {}),
    };
  });
  for (const entries of links.values())
    for (const u of entries)
      unmatched.push({ directory: u.directory, stage: u.stage });
  const generated = report.sources
    .filter((s) => s.generated)
    .map((s) => s.path);
  const checked = functions.filter((f) => f.evidence).length;
  return {
    status: "OK",
    schema: 1,
    scope:
      "Discovered top-level functions only. No claim about applications, effects or deployment.",
    counts: {
      functions: functions.length,
      tested: checked,
      restricted_integers: functions.filter(
        (f) => f.evidence?.restricted_integers,
      ).length,
      remaining: functions.length - checked,
      unhandled_exports: report.unhandled.length,
      unreadable: report.skipped.length,
      unresolved_imports: report.unresolved.length,
    },
    functions,
    steps: report.steps,
    unhandled: report.unhandled,
    skipped: report.skipped,
    unresolved: report.unresolved,
    generated,
    unmatched,
  };
}

export const workspaceOption = {
  workspaces: {
    type: "string",
    description: "A trusted port directory or parent with existing workspaces",
  },
};
export const obligationCommands = {
  obligations: [
    "[ROOT]",
    "Inventory function coverage and exports still needing review",
    workspaceOption,
    obligations,
  ],
};
