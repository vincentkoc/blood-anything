import { readdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { plan } from "./plan.mjs";
import { sourceName } from "./syntax.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";

async function summarize(path, name, maxFiles) {
  const languages = new Set();
  let generated = 0;
  try {
    const report = await plan([path], { maxFiles }, (_name, parsed, skip) => {
      if (skip) generated++;
      else languages.add(parsed.language);
    });
    return {
      name,
      status: report.truncated
        ? "PARTIAL"
        : report.skipped.length
          ? "SKIPPED_FILES"
          : !languages.size
            ? "EMPTY"
            : "OK",
      languages: [...languages].sort(),
      functions: report.entries.length,
      automatic: report.counts.automatic ?? 0,
      needs_types: report.counts.needs_types ?? 0,
      manual: report.counts.manual ?? 0,
      outside_contract: report.counts.outside_contract ?? 0,
      generated,
      skipped: report.skipped.length,
    };
  } catch (error) {
    if (!["EACCES", "ENOENT", "EPERM", "ENOTDIR"].includes(error.code))
      throw error;
    return { name, status: "UNREADABLE", reason: error.code };
  }
}

export async function projects([path = "."], flags = {}) {
  const limit = integer(flags.limit ?? 10, "--limit", 1, 100);
  const offset = integer(
    flags.offset ?? 0,
    "--offset",
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const maxFiles = integer(flags["max-files"] ?? 200, "--max-files", 1, 2000);
  ensure(lstatSync(path).isDirectory(), "expected a parent directory");
  const dirs = readdirSync(path, { withFileTypes: true })
    .filter((row) => row.isDirectory() && sourceName(row.name))
    .map((row) => row.name)
    .sort();
  const page = dirs.slice(offset, offset + limit);
  const projects = [];
  for (const name of page)
    projects.push(await summarize(join(path, name), name, maxFiles));
  const next = offset + projects.length;
  return {
    schema: 1,
    mode: "projects",
    status: "OK",
    total: dirs.length,
    offset,
    limit,
    max_files: maxFiles,
    next_offset: next < dirs.length ? next : null,
    projects,
    scope:
      "Immediate subdirectories. Static candidates only. A partial row covers the first source files in path order.",
  };
}

export function renderProjects(report) {
  return [
    ...report.projects.map((row) => {
      const name = JSON.stringify(row.name);
      if (row.reason) return name + "  " + row.status + "  " + row.reason;
      return [
        name,
        row.status,
        row.languages.join(", ") || "no readable sources",
        row.automatic + "/" + row.functions + " automatic drafts",
        row.needs_types + " need types",
        row.manual + " manual",
        row.outside_contract + " outside contract",
        row.skipped + " skipped",
        row.generated + " generated",
      ].join("  ");
    }),
    report.projects.length +
      " of " +
      report.total +
      " directories. Static inspection only.",
    ...(report.next_offset === null
      ? []
      : ["Continue with --offset " + report.next_offset]),
  ].join("\n");
}

export const projectsCommands = {
  projects: [
    "[FOLDER]",
    "Compare candidate counts across immediate subdirectories without executing them",
    {
      limit: {
        type: "string",
        description: "Directories per page, 1 to 100 (default 10)",
      },
      offset: {
        type: "string",
        description: "Start at this directory index (default 0)",
      },
      "max-files": {
        type: "string",
        description: "Source files per directory, 1 to 2000 (default 200)",
      },
    },
    projects,
  ],
};
