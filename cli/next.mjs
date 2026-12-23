import { join } from "node:path";
import { obligations, workspaceOption } from "./obligations.mjs";

const rank = (row) =>
  row.next
    ? 0
    : row.stage !== "unstarted"
      ? 1
      : ({ automatic: 2, needs_types: 3, manual: 4, outside_contract: 5 }[
          row.decision
        ] ?? 6);

export function choose(report, root) {
  const todo = report.functions.filter((f) => !f.evidence);
  todo.sort((a, b) => a.wave - b.wave || rank(a) - rank(b));
  const row = todo[0];
  if (row) {
    const inspect = [
      "blood-anything",
      "plan",
      join(root, row.path),
      "--function",
      row.name,
      "--json",
    ];
    const reason =
      row.workspace_note ??
      {
        ambiguous:
          "Multiple workspaces target this function. Select one explicitly.",
        busy: "A writer is active. Inspect that run before continuing.",
        implement:
          "Implement the reviewed signature and compare recorded cases.",
        recorded: "Review the recording and implementation, then verify them.",
        unstarted: row.reason,
      }[row.stage] ??
      "Review this workspace before continuing.";
    const cycle =
      report.steps.find((s) => s.cycle && s.files.includes(row.path))?.files ??
      [];
    return {
      action:
        row.stage === "unstarted" ? "review" : row.next ? "resume" : "inspect",
      reason,
      wave: row.wave,
      path: row.path,
      function: row.name,
      stage: row.stage,
      cycle,
      argv: row.stage === "unstarted" ? inspect : row.next,
    };
  }
  const problem =
    report.skipped[0] ?? report.unhandled[0] ?? report.unresolved[0];
  if (problem)
    return {
      action: "inspect",
      path: problem.path,
      reason: problem.reason,
      argv: null,
    };
  if (report.unmatched.length)
    return {
      action: "inspect",
      reason: "A workspace has no matching function in this source tree.",
      argv: null,
    };
  if (!report.functions.length)
    return {
      action: "inspect",
      reason:
        "No function boundaries discovered. Review project scope and application fixtures.",
      argv: null,
    };
  return {
    action: "review_delivery",
    reason: report.functions.some((f) => f.evidence?.restricted_integers)
      ? "Each inventoried function has a current gate. Review restricted integer inputs with summary --view restricted before checking integration and app behavior."
      : "Each inventoried function has a current gate. Review uncovered app behavior and integration separately.",
    argv: null,
  };
}

export async function next([root = "."], flags = {}) {
  const report = await obligations([root], flags);
  return {
    status: "OK",
    counts: report.counts,
    recommendation: choose(report, root),
  };
}

export const nextCommands = {
  next: [
    "[ROOT]",
    "Suggest a dependency-aware next step without executing it",
    workspaceOption,
    next,
  ],
};
