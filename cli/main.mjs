import { rangeNotice } from "./contract.mjs";
import { gateCommands } from "./gate.mjs";
import { comparisonCommands } from "./compare.mjs";
import { propertyCommands } from "./properties.mjs";
import { workspaceCommands } from "./workspace.mjs";
import { planCommands } from "./plan.mjs";
import { analysisCommands } from "./analyze.mjs";
import { convertCommands } from "./convert.mjs";
import { deliverCommands } from "./deliver.mjs";
import { libraryCommands } from "./library.mjs";
import { confidenceCommands } from "./confidence.mjs";
import { statusCommands } from "./status.mjs";
import { setupCommands } from "./setup.mjs";
import { projectsCommands, renderProjects } from "./projects.mjs";
import { projectCommands } from "./project.mjs";
import { obligationCommands } from "./obligations.mjs";
import { nextCommands } from "./next.mjs";
import { profileCommands } from "./profile.mjs";
import { batchCommands } from "./batch.mjs";
import { composeCommands } from "./compose.mjs";
import { renderInspection } from "./app/inspect.mjs";
import { appCommands } from "./app/main.mjs";
import { verifierCommands } from "./verifier.mjs";
import { challengeCommands } from "./challenge.mjs";
import { shrinkCommands } from "./shrink.mjs";
import { markdown, reportCommands } from "./report.mjs";
import { canaryCommands } from "./canary.mjs";
import { mutationCommands } from "./mutation.mjs";
import { selftestCommands } from "./selftest.mjs";
import { routeCommands } from "./route.mjs";
import { benchCommands } from "./bench.mjs";
import { captureCommands } from "./capture.mjs";
import { summaryCommands } from "./agent/summary.mjs";
import { inspectCommands } from "./agent/inspect.mjs";
import { mcpCommands } from "./agent/mcp.mjs";
import { guideCommands } from "./agent/guide.mjs";
import { exerciseCommands } from "./agent/exercises.mjs";
import { toolchainCommands } from "./toolchain/install.mjs";
import { driftCommands } from "./drift.mjs";
import { demoCommands, renderDemo } from "./demo.mjs";
import { contractCommands, renderContract } from "./portable.mjs";
import { parseArgs } from "node:util";
import { doctor } from "./doctor.mjs";
import { ensure, version } from "./system.mjs";

const commands = {
  ...analysisCommands,
  ...workspaceCommands,
  ...propertyCommands,
  ...comparisonCommands,
  ...gateCommands,
  ...planCommands,
  ...convertCommands,
  ...deliverCommands,
  ...libraryCommands,
  ...confidenceCommands,
  ...statusCommands,
  ...setupCommands,
  ...projectCommands,
  ...projectsCommands,
  ...obligationCommands,
  ...nextCommands,
  ...profileCommands,
  ...batchCommands,
  ...composeCommands,
  ...appCommands,
  ...verifierCommands,
  ...challengeCommands,
  ...shrinkCommands,
  ...reportCommands,
  ...canaryCommands,
  ...mutationCommands,
  ...selftestCommands,
  ...routeCommands,
  ...benchCommands,
  ...captureCommands,
  ...summaryCommands,
  ...inspectCommands,
  ...mcpCommands,
  ...guideCommands,
  ...exerciseCommands,
  ...toolchainCommands,
  ...driftCommands,
  ...demoCommands,
  ...contractCommands,
  doctor: [
    "",
    "Check Blood, Clang and optional source runtimes",
    {
      language: {
        type: "string",
        description: "Require the selected source runtime",
      },
      build: {
        type: "boolean",
        description:
          "Compile and test a native program and exercise the selected source driver",
      },
    },
    doctor,
  ],
};

export function describe(name) {
  const keys = name ? [name] : Object.keys(commands);
  return {
    status: "OK",
    schema: 1,
    version,
    commands: keys.map((key) => {
      ensure(Object.hasOwn(commands, key), "unknown command: " + key);
      const [usage, description, options] = commands[key];
      return { name: key, usage, description, options, json: key !== "mcp" };
    }),
  };
}

function help(name) {
  if (name) {
    ensure(Object.hasOwn(commands, name), "unknown command: " + name);
    const [usage, summary, flags] = commands[name];
    return [
      "blood-anything " +
        name +
        " " +
        usage +
        (name === "mcp" ? "" : " [--json]"),
      summary,
      ...Object.entries(flags).map(
        ([option, spec]) =>
          "  --" +
          option +
          (spec.type === "string" ? " VALUE" : "") +
          "  " +
          spec.description,
      ),
    ].join("\n");
  }
  return [
    "Blood Anything " + version,
    "Usage: blood-anything COMMAND [arguments] [--json]",
    "",
    ...Object.entries(commands).map(
      ([key, [, summary]]) => "  " + key.padEnd(16) + summary,
    ),
    "",
    "Run blood-anything COMMAND --help for details. Trusted local projects only.",
  ].join("\n");
}

function quote(arg) {
  return /^[a-zA-Z0-9_./-]+$/.test(arg)
    ? arg
    : "'" + arg.replaceAll("'", "'\\''") + "'";
}

export function render(report) {
  if (report.mode === "contract") return renderContract(report);
  if (report.mode === "projects") return renderProjects(report);
  if (report.mode === "demo") return renderDemo(report);
  if (report.mode === "app-inspect") return renderInspection(report);
  if (report.mode === "app-drift")
    return [
      "app drift: " +
        report.status +
        "  " +
        report.matched +
        "/" +
        report.total +
        " match",
      report.source_changed === null
        ? "No tracked source files"
        : report.source_changed
          ? "Tracked sources changed"
          : "Tracked sources unchanged",
      ...(report.first_mismatch ? [JSON.stringify(report.first_mismatch)] : []),
      ...(report.requires_gate
        ? ["Delivery blocked. Run a new package gate."]
        : []),
    ].join("\n");
  if (report.status === "EXHAUSTED" && report.mode === "fuzz")
    return (
      "fuzz: EXHAUSTED  The gate already covers all " +
      report.domain_size +
      " inputs. No new comparison ran." +
      rangeNotice(report.int_range)
    );
  if (report.filename && report.sha256 && report.url) {
    if (report.directory)
      return [
        report.compiler,
        "Installed in " + report.directory,
        "export PATH=" + quote(report.directory) + ':"$PATH"',
      ].join("\n");
    if (report.archive)
      return "Verified " + report.archive + "  " + report.sha256;
    return [
      report.url,
      report.bytes + " bytes",
      "SHA-256  " + report.sha256,
      "Run blood-anything toolchain install NEW_DIR to install.",
    ].join("\n");
  }
  if (report.tasks)
    return report.tasks
      .map(({ id, description }) => id + "  " + description)
      .join("\n");
  if (report.exercise && report.task)
    return report.directory + "\n" + report.task.trimEnd();
  if (report.exercise && report.rebuild)
    return [
      report.exercise + "  " + report.status,
      report.submitted_calls + " calls in the submitted gate",
      report.rebuild.matched +
        "/" +
        report.rebuild.total +
        " matched in a clean rebuild",
      report.additional
        ? report.additional.matched +
          "/" +
          report.additional.total +
          " matched on additional cases"
        : "additional cases skipped after a failed rebuild",
      ...(report.first_mismatch || report.first_violation
        ? [JSON.stringify(report.first_mismatch ?? report.first_violation)]
        : []),
    ].join("\n");
  if (report.mode === "compiler-guide")
    return (
      report.text?.trimEnd() ??
      report.topics.map((t) => t.id.padEnd(15) + t.summary).join("\n")
    );
  if (report.topic && report.markdown) return report.markdown.trimEnd();
  if (report.languages && Array.isArray(report.checks)) {
    const failures = report.checks.filter((item) => !item.passed);
    return [
      "selftest: " +
        report.status +
        "  " +
        report.passed +
        "/" +
        report.total +
        " checks  " +
        report.languages.join(", "),
      ...failures.map((row) =>
        [row.language, row.scenario, row.error].filter(Boolean).join("  "),
      ),
    ].join("\n");
  }
  if (report.mode === "canary")
    return (
      "canary: " +
      report.status +
      "  " +
      report.control_matches +
      " control matches, " +
      report.rejected +
      "/" +
      report.perturbed +
      " altered answers rejected" +
      rangeNotice(report.int_range)
    );
  if (report.mode === "bench" && report.sweep) {
    return [
      "calls   original ms   Blood ms   Blood pair wins" +
        rangeNotice(report.int_range),
      ...report.sweep.map(
        (r) =>
          String(r.calls_per_batch).padEnd(8) +
          r.original_ms.toFixed(3).padEnd(14) +
          r.native_ms.toFixed(3).padEnd(11) +
          r.native_wins +
          "/" +
          r.rounds +
          (r.repeated_positions
            ? "  (" + r.repeated_positions + " repeated positions)"
            : ""),
      ),
      report.sustained_from === null
        ? "No sustained crossover observed."
        : "Sustained lead from " +
          report.sustained_from +
          " calls in this sample.",
      report.scope,
    ].join("\n");
  }
  if (report.mode === "bench") {
    return [
      "bench: " +
        report.rounds +
        " pairs, " +
        report.calls_per_batch +
        " calls per batch" +
        rangeNotice(report.int_range),
      "original " +
        report.original_ms.toFixed(3) +
        " ms, Blood " +
        report.native_ms.toFixed(3) +
        " ms",
      "original / Blood " + report.original_over_native.toFixed(3),
      report.scope,
    ].join("\n");
  }
  if (report.mode === "mutation") {
    const { recorded, additional, survived, inconclusive } = report.counts;
    return [
      "mutate: " +
        report.status +
        "  " +
        recorded +
        " detected by recording, " +
        additional +
        " by additional cases, " +
        survived +
        " survived, " +
        inconclusive +
        " inconclusive" +
        rangeNotice(report.int_range),
      ...report.trials.map(
        (row) =>
          "line " +
          row.line +
          "  " +
          row.from +
          " to " +
          row.to +
          "  " +
          row.outcome,
      ),
      report.truncated ? "Reached variant limit. More edits remain." : null,
      report.scope,
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (report.status === "REPRODUCED")
    return [
      "Checked " +
        report.trials +
        " candidates" +
        (report.budget_exhausted ? " (budget exhausted)" : ""),
      JSON.stringify(report.best),
    ].join("\n");
  if (
    report.status === "OK" &&
    ["native", "original", "shadow"].includes(report.mode)
  )
    return (
      "JavaScript route: " +
      report.mode +
      (report.gate_id ? "  " + report.gate_id : "")
    );
  if (report.stage && report.directory)
    return [
      report.stage + "  " + report.directory + rangeNotice(report.int_range),
      report.routing
        ? "route: " + report.routing.mode + " (" + report.routing.status + ")"
        : null,
      report.reason,
      report.next?.map(quote).join(" "),
    ]
      .filter(Boolean)
      .join("\n");
  if (report.manifest_sha256 && report.units) {
    return [
      report.status,
      ...report.units.map((row) =>
        [
          row.id,
          (row.status ?? row.decision) + rangeNotice(row.int_range),
          row.action,
          row.error,
        ]
          .filter(Boolean)
          .join("  "),
      ),
    ].join("\n");
  }
  if (report.units && report.counts)
    return (
      report.units
        .map(
          (unit) =>
            unit.stage.padEnd(18) +
            unit.directory +
            rangeNotice(unit.int_range),
        )
        .join("\n") || "no workspaces"
    );
  if (report.results && Array.isArray(report.results))
    return "results " + JSON.stringify(report.results);
  if (report.gate && report.domain) {
    return [
      render(report.gate),
      "domain: " + report.domain,
      ...(report.routing
        ? ["route: " + report.routing.mode + " (" + report.routing.status + ")"]
        : []),
      ...report.warnings.map((note) => "warning: " + note),
    ].join("\n");
  }
  if (report.groups && typeof report.matched === "number") {
    const verb = report.translation ? "convert" : report.mode;
    const groups = Object.entries(report.groups)
      .map(([group, n]) => n + " " + group)
      .join(", ");
    const lines = [
      verb +
        ": " +
        report.status +
        "  " +
        report.matched +
        "/" +
        report.total +
        " match (" +
        groups +
        ")" +
        rangeNotice(report.int_range),
    ];
    if (report.mode === "fuzz")
      lines.push(report.added + " additional inputs outside the gate sample");
    if (report.seed !== undefined)
      lines.push(
        "--seed " + report.seed + " --count " + report.requested_per_group,
      );
    if (report.first_mismatch)
      lines.push(JSON.stringify(report.first_mismatch));
    if (
      report.first_trap &&
      report.first_trap.index !== report.first_mismatch?.index
    )
      lines.push(JSON.stringify(report.first_trap));
    if (report.unrun)
      lines.push(report.unrun + " inputs not run after the trap");
    if (report.first_violation)
      lines.push(JSON.stringify(report.first_violation));
    if (report.mode === "drift") {
      lines.push(
        report.changes.length
          ? "changed: " + report.changes.join(", ")
          : "source identity unchanged",
      );
      lines.push("Historical answers only. No port was approved.");
      if (report.requires_gate) lines.push("Delivery blocked. Run a new gate.");
    }
    if (report.directory) lines.push(report.directory);
    for (const note of report.warnings ?? []) lines.push("warning: " + note);
    return lines.join("\n");
  }
  if (report.scope === "function" && report.comparisons)
    return markdown(report).trimEnd();
  if (report.status === "ERROR") return "error: " + report.error;
  if (report.view && Array.isArray(report.rows)) {
    return [
      report.counts.tested +
        "/" +
        report.counts.functions +
        " inventoried functions checked, " +
        report.total +
        " in " +
        report.view,
      ...report.rows.map((r) =>
        [
          r.id,
          r.stage ?? r.kind,
          r.language,
          r.path ? r.path + (r.line ? ":" + r.line : "") : null,
          r.name,
          r.abbreviated ? "(abbreviated)" : null,
          r.restricted_integers ? "[restricted integer inputs]" : null,
        ]
          .filter(Boolean)
          .join("  "),
      ),
      ...(report.next_offset === null
        ? []
        : ["Continue with --offset " + report.next_offset]),
      report.scope,
    ].join("\n");
  }
  if (report.id && report.guidance)
    return [
      report.path + ":" + report.line + " " + report.name,
      report.decision + "  " + report.stage,
      report.signature,
      ...(report.verification?.matched !== undefined
        ? [
            "checked " +
              report.verification.matched +
              "/" +
              report.verification.total +
              "  " +
              report.verification.status +
              (report.verification.restricted_integers
                ? " [restricted integer inputs]"
                : ""),
          ]
        : []),
      report.guidance,
    ]
      .filter(Boolean)
      .join("\n");
  if (report.workload_seconds !== undefined && report.functions) {
    return [
      report.runtime +
        " workload, " +
        (report.workload_seconds * 1000).toFixed(2) +
        " ms",
      ...report.functions.map(
        (f) =>
          f.path +
          ":" +
          f.line +
          " " +
          f.name +
          "  " +
          f.calls +
          " calls, " +
          (100 * f.share).toFixed(2) +
          "% inclusive, ceiling " +
          (f.speedup_ceiling === null
            ? "unbounded"
            : f.speedup_ceiling.toFixed(3) + "x"),
      ),
      report.omitted +
        " omitted, " +
        report.skipped.length +
        " unreadable files",
      report.note,
      report.review?.map(quote).join(" ") ?? "No matching calls found.",
    ].join("\n");
  }
  if (report.recommendation) {
    const r = report.recommendation;
    return [
      r.action + "  " + [r.path, r.function].filter(Boolean).join(" "),
      r.reason,
      r.cycle?.length ? "Review cycle: " + r.cycle.join(", ") : null,
      r.argv?.map(quote).join(" "),
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (report.functions && report.unhandled) {
    const counts = report.counts;
    return [
      ...report.functions.map(
        (row) =>
          row.stage.padEnd(15) +
          row.path +
          ":" +
          row.line +
          " " +
          row.name +
          (row.evidence?.restricted_integers
            ? " [restricted integer inputs]"
            : ""),
      ),
      ...report.unhandled.map(
        (r) =>
          "review         " +
          r.path +
          ":" +
          r.line +
          " " +
          (r.name ?? "?") +
          "  " +
          r.reason,
      ),
      counts.tested +
        "/" +
        counts.functions +
        " functions tested, " +
        counts.unreadable +
        " unreadable files, " +
        counts.unresolved_imports +
        " unresolved imports",
      report.scope,
    ].join("\n");
  }
  if (report.steps && report.sources) {
    return [
      ...report.steps.map(
        (step) =>
          "wave " +
          step.wave +
          (step.cycle ? " (cycle)" : "") +
          "  " +
          step.files.join(", "),
      ),
      report.entries.length +
        " functions, " +
        report.skipped.length +
        " unreadable, " +
        report.unresolved.length +
        " unresolved imports",
      report.scope,
    ].join("\n");
  }
  if (report.entries && report.counts) {
    const lines = report.entries.map(
      (e) =>
        e.decision.padEnd(17) +
        e.path +
        ":" +
        e.line +
        " " +
        e.name +
        "  " +
        e.reason,
    );
    const skipped = report.skipped.map(
      (e) => "skipped          " + e.path + "  " + e.reason,
    );
    return [
      ...lines,
      ...skipped,
      Object.entries(report.counts)
        .map(([k, v]) => v + " " + k)
        .join(", ") || "no candidates",
    ].join("\n");
  }
  if (report.candidates) {
    const lines = report.candidates.map(
      (c) =>
        c.path +
        ":" +
        c.line +
        "  " +
        c.name +
        "(" +
        c.params.join(", ") +
        ")  " +
        c.risks.join(", "),
    );
    return [
      ...lines,
      report.candidates.length +
        " candidates, " +
        report.skipped.length +
        " skipped files",
    ].join("\n");
  }
  if (report.checks && report.required) {
    return Object.entries(report.checks)
      .map(
        ([name, info]) =>
          (info.ok
            ? "ok"
            : report.required.includes(name)
              ? (info.reason ?? "missing")
              : "optional"
          ).padEnd(13) +
          name.padEnd(10) +
          (info.version ?? "") +
          " " +
          (info.remedy ?? ""),
      )
      .join("\n");
  }
  return JSON.stringify(report, null, 2);
}

export async function main(argv) {
  const json = argv.includes("--json");
  let report;
  try {
    ensure(
      Number(process.versions.node.split(".")[0]) >= 24,
      "use Node 24 or later",
    );
    const [command, ...args] = argv;
    if (
      !command ||
      ["--help", "-h", "help"].includes(command) ||
      args.includes("--help") ||
      args.includes("-h")
    ) {
      const topic =
        command === "help"
          ? args.find((value) => value !== "--json")
          : command?.startsWith("-")
            ? undefined
            : command;
      console.log(json ? JSON.stringify(describe(topic)) : help(topic));
      return 0;
    }
    if (["--version", "-V", "version"].includes(command)) {
      console.log(json ? JSON.stringify({ status: "OK", version }) : version);
      return 0;
    }
    ensure(Object.hasOwn(commands, command), "unknown command: " + command);
    const [usage, , flags, action] = commands[command];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--int-range") {
        ensure(i + 2 < args.length, "--int-range expects LOW HIGH");
        args.splice(i, 3, "--int-range=" + args[i + 1] + ".." + args[i + 2]);
      } else if (args[i] === "--seed" && /^-\d+$/.test(args[i + 1])) {
        args.splice(i, 2, "--seed=" + args[i + 1]);
      }
    }
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      strict: true,
      options: { ...flags, json: { type: "boolean" } },
    });
    const fields = usage.split(" ").filter(Boolean);
    ensure(
      positionals.length >= fields.filter((v) => !v.startsWith("[")).length &&
        positionals.length <= fields.length,
      "usage: blood-anything " + command + " " + usage,
    );
    report = await action(positionals, values, command);
    if (command === "mcp") return 0;
  } catch (error) {
    report = { status: "ERROR", error: error.message };
  }
  if (json && argv[0] !== "mcp") console.log(JSON.stringify(report));
  else if (report.status === "ERROR") console.error(render(report));
  else console.log(render(report));
  return (
    { FAIL: 1, ERROR: 2, MISSING: 2, UNSUPPORTED: 2, EXHAUSTED: 2 }[
      report.status
    ] ?? 0
  );
}
