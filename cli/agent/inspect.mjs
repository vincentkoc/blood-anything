import { obligations, workspaceOption } from "../obligations.mjs";
import { summarize } from "../report.mjs";
import { ensure } from "../system.mjs";
import { identifier, functionRow, pageBytes } from "./summary.mjs";

const guidance = {
  unstarted:
    "Review the source and callers. Choose a new workspace only after selecting a boundary.",
  bridged: "Review the cases and source before recording.",
  implement: "Implement the stub in this workspace. Preserve the baseline.",
  needs_properties: "Check and freeze the requested predicates before gating.",
  recorded: "Inspect the recording and implementation before gating.",
  passed:
    "Review uncovered inputs, integration and consumer behavior separately.",
  stale: "Check the local brief for changed files or missing evidence.",
  repair:
    "Inspect the local counterexample. Preserve both the seed and the probe count.",
  busy: "A writer is active. Leave this workspace alone.",
  interrupted: "Inspect the incomplete check and confirm no writer is active.",
  ambiguous: "Select the matching workspace explicitly.",
};

export function detail(data, id) {
  ensure(/^[0-9a-f]{24}$/.test(id), "expected an ID from summary");
  const matches = data.functions.filter((row) => identifier(row) === id);
  ensure(matches.length === 1, "candidate unavailable. Refresh summary.");
  const row = matches[0];
  const step = data.steps.find((step) => step.files.includes(row.path));
  const result = {
    status: "OK",
    schema: 1,
    ...functionRow(row),
    parameters: row.params.length,
    ...(["passed", "repair"].includes(row.stage) && row.directory
      ? { verification: summarize(row.directory) }
      : {}),
    risks: row.risks,
    signature: row.signature?.length <= 512 ? row.signature : null,
    boundary_hints: row.probes ?? 0,
    cycle_size: step?.cycle ? step.files.length : 0,
    guidance:
      row.stage === "unstarted" && row.decision === "outside_contract"
        ? "Choose a different boundary or an app contract."
        : (guidance[row.stage] ??
          "Review this workspace locally before proceeding."),
  };
  ensure(
    Buffer.byteLength(JSON.stringify(result)) <= pageBytes,
    "inspection exceeded its size bound",
  );
  return result;
}
export async function inspect([root, id], flags = {}) {
  return detail(await obligations([root], flags), id);
}
export const inspectCommands = {
  inspect: [
    "ROOT ID",
    "Describe one candidate using its summary ID",
    workspaceOption,
    inspect,
  ],
};
