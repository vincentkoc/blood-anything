import { approved, compileAndRun } from "./gate.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";
import { compare } from "./compare.mjs";

const edits = new Map([
  [">=", ">"],
  ["<=", "<"],
  [">", ">="],
  ["<", "<="],
  ["==", "!="],
  ["!=", "=="],
  ["&&", "||"],
  ["||", "&&"],
  ["true", "false"],
  ["false", "true"],
]);

// Conservative lexical edits. A changed program that cannot be compiled and
// replayed is inconclusive and cannot be credited to the test data.
export function* variants(code) {
  const tokens =
    /\/\/[^\n]*|\/\*|\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|->|=>|<<|>>|>=|<=|==|!=|&&|\|\||[<>]|\b(?:true|false)\b/g;
  let depth = 0;
  for (const match of code.matchAll(tokens)) {
    const token = match[0];
    if (token === "/*") {
      depth++;
      continue;
    }
    if (token === "*/") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth || !edits.has(token)) continue;
    const change = edits.get(token),
      i = match.index;
    yield {
      line: code.slice(0, i).split("\n").length,
      from: token,
      to: change,
      code: code.slice(0, i) + change + code.slice(i + token.length),
    };
  }
}

export function classify(probe) {
  if (probe.status === "PASS") return "survived";
  return probe.first_mismatch.group === "recorded" ? "recorded" : "additional";
}

export function mutate([dir], flags = {}) {
  const limit = integer(flags.limit ?? 8, "--limit", 1, 64);
  const { target, report, calls, expected } = approved(dir);
  const control = compileAndRun(target, calls);
  ensure(
    control.build.compiler === report.compiler,
    "compiler changed since approval; rerun the gate",
  );
  const run = (values) =>
    compare(calls, expected, values, report.groups, target.result);
  ensure(
    run(control.actual).status === "PASS",
    "unchanged control differs from approval",
  );
  const counts = { recorded: 0, additional: 0, survived: 0, inconclusive: 0 };
  const trials = [];
  let truncated = false;
  for (const { code, ...edit } of variants(target.code)) {
    if (trials.length === limit) {
      truncated = true;
      break;
    }
    let result;
    try {
      const { actual } = compileAndRun({ ...target, code }, calls, false);
      const comparison = run(actual);
      result = {
        ...edit,
        outcome: classify(comparison),
        mismatches: comparison.total - comparison.matched,
      };
    } catch {
      result = { ...edit, outcome: "inconclusive" };
    }
    counts[result.outcome]++;
    trials.push(result);
  }
  ensure(
    approved(dir).report.gate_id === report.gate_id,
    "approval changed during mutation trials",
  );
  const detected = counts.recorded + counts.additional;
  const conclusive = detected + counts.survived;
  const clean = detected > 0 && !counts.survived && !counts.inconclusive;
  return {
    status: flags.strict && !clean ? "FAIL" : "OK",
    mode: "mutation",
    int_range: target.int_range,
    trials,
    counts,
    detected,
    conclusive,
    truncated,
    scope:
      "Single operator changes against approved answers. A surviving variant may be equivalent. Compile or execution failures are inconclusive.",
  };
}

export const mutationCommands = {
  mutate: [
    "DIR",
    "Test isolated operator edits against approved calls",
    {
      limit: {
        type: "string",
        description: "Maximum variants, 1–64 (default 8)",
      },
      strict: {
        type: "boolean",
        description:
          "Fail for no detections, survivors or inconclusive variants",
      },
    },
    mutate,
  ],
};
