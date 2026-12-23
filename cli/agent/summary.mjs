import { obligations, workspaceOption } from "../obligations.mjs";
import { digest, ensure } from "../system.mjs";
import { integer } from "../probes.mjs";

export const views = ["functions", "open", "restricted", "issues"];
export const pageBytes = 16384;

export function identifier({ path, line, name }) {
  return digest(JSON.stringify([path, line, name])).slice(0, 24);
}

function location(row) {
  const result = {};
  for (const [key, limit] of [
    ["path", 240],
    ["name", 100],
  ]) {
    if (typeof row[key] !== "string") continue;
    const text = row[key];
    // Control characters stay visible in both terminal and agent views.
    const part = text
      .slice(0, limit)
      .toWellFormed()
      .replace(/[\x00-\x1f\x7f-\x9f]/g, "�");
    result[key] = part;
    if (text !== part) result.abbreviated = true;
  }
  if (Number.isSafeInteger(row.line)) result.line = row.line;
  return result;
}

export function functionRow(row) {
  return {
    id: identifier(row),
    ...location(row),
    language: row.language,
    wave: row.wave,
    decision: row.decision,
    stage: row.stage,
    ...(row.evidence
      ? {
          checked_calls: row.evidence.calls,
          restricted_integers: row.evidence.restricted_integers,
        }
      : {}),
  };
}

function* issues(data) {
  for (const [items, kind] of [
    [data.skipped, "unreadable"],
    [data.unhandled, "unhandled_export"],
    [data.unresolved, "unresolved_import"],
  ])
    for (const item of items) yield { kind, ...location(item) };
  for (const path of data.generated)
    yield { kind: "generated", ...location({ path }) };
  for (const unused of data.unmatched) yield { kind: "unmatched_workspace" };
}

export function page(data, flags = {}) {
  const { view = "functions" } = flags;
  ensure(views.includes(view), "choose a view: " + views.join(", "));
  const limit = integer(flags.limit ?? 12, "--limit", 1, 50);
  const offset = integer(
    flags.offset ?? 0,
    "--offset",
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const source = view === "issues" ? issues(data) : data.functions;
  const languages = {},
    stages = {};
  for (const { language, stage } of data.functions) {
    languages[language] = (languages[language] ?? 0) + 1;
    stages[stage] = (stages[stage] ?? 0) + 1;
  }
  const rows = [];
  let total = 0,
    bytes = 0,
    full = false;
  for (const row of source) {
    if (view === "open" && row.evidence) continue;
    if (view === "restricted" && !row.evidence?.restricted_integers) continue;
    if (total++ < offset || rows.length >= limit || full) continue;
    const value = view === "issues" ? row : functionRow(row);
    bytes += Buffer.byteLength(JSON.stringify(value)) + 1;
    if (bytes > pageBytes - 2048) full = true;
    else rows.push(value);
  }
  const end = offset + rows.length;
  const result = {
    status: "OK",
    schema: 1,
    view,
    offset,
    total,
    next_offset: end < total ? end : null,
    rows,
    counts: {
      ...data.counts,
      generated: data.generated.length,
      unmatched_workspaces: data.unmatched.length,
    },
    languages,
    stages,
    scope:
      "Top-level function inventory and current workspace evidence. Application behavior and deployment are separate.",
  };
  ensure(
    Buffer.byteLength(JSON.stringify(result)) <= pageBytes,
    "summary exceeded its size bound",
  );
  return result;
}

export async function summary([root = "."], flags = {}) {
  return page(await obligations([root], flags), flags);
}

export const summaryCommands = {
  summary: [
    "[ROOT]",
    "Page through compact migration status without running project code",
    {
      ...workspaceOption,
      view: {
        type: "string",
        description: "functions, open, restricted or issues",
      },
      offset: { type: "string", description: "Start at this zero-based row" },
      limit: {
        type: "string",
        description: "Return up to this many rows (1–50, default 12)",
      },
    },
    summary,
  ],
};
