import { realpathSync, lstatSync } from "node:fs";
import { relative, join } from "node:path";
import { profileESM } from "./workload/profile.mjs";
import { defaultExport } from "./workload/facade.mjs";
import { js, languageFor } from "./syntax.mjs";
import { scan } from "./analyze.mjs";
import { workload } from "./observe.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";
const key = (path, line, name) => JSON.stringify([path, line, name]);

export function attribute(root, candidates, stats, minimum = 1) {
  const included = new Set(
    candidates
      .filter((c) => c.language === "python" || js(c.language))
      .map((c) => key(c.path, c.line, c.name)),
  );
  ensure(
    Number.isFinite(stats.elapsed) && stats.elapsed > 0,
    "invalid workload duration",
  );
  const functions = [];
  for (const [file, line, name, calls, duration] of stats.entries) {
    if (file.startsWith("<") || calls < minimum) continue;
    const path = relative(root, file);
    if (!included.has(key(path, line, name))) continue;
    ensure(
      Number.isFinite(duration) && duration >= 0 && Number.isSafeInteger(calls),
      "invalid profile entry",
    );
    const share = Math.min(1, duration / stats.elapsed);
    functions.push({
      path,
      line,
      name,
      calls,
      inclusive_seconds: duration,
      share,
      speedup_ceiling: share === 1 ? null : 1 / (1 - share),
    });
  }
  functions.sort((a, b) => b.share - a.share || b.calls - a.calls);
  return {
    status: "OK",
    workload_seconds: stats.elapsed,
    functions,
    note: "Inclusive times overlap. Each ceiling assumes this function and its callees cost zero. No native speedup was measured.",
  };
}

export async function profile([path, script], flags = {}) {
  const root = realpathSync(path);
  ensure(lstatSync(root).isDirectory(), "expected a project directory");
  const minimum = integer(
    flags["min-calls"] ?? 1,
    "--min-calls",
    1,
    Number.MAX_SAFE_INTEGER,
  );
  const limit =
    flags.limit === undefined
      ? Infinity
      : integer(flags.limit, "--limit", 1, 1000);
  const defaults = new Set();
  const esm = js(languageFor(script));
  ensure(
    esm || !languageFor(script) || languageFor(script) === "python",
    "expected a Python or ESM workload",
  );
  const { entries, skipped } = await scan(root, null, (name, p) => {
    if (esm && js(p.language) && defaultExport(p)) defaults.add(name);
  });
  const stats = esm
    ? profileESM(root, realpathSync(script), entries, defaults)
    : workload(script);
  const ranked = attribute(root, entries, stats, minimum);
  const functions = ranked.functions.slice(0, limit);
  const first = functions[0];
  return {
    ...ranked,
    functions,
    omitted: ranked.functions.length - functions.length,
    review: first
      ? [
          "blood-anything",
          "plan",
          join(path, first.path),
          "--function",
          first.name,
          "--json",
        ]
      : null,
    runtime: esm ? "node" : "python",
    skipped,
  };
}

export const profileCommands = {
  "worth-it": [
    "ROOT SCRIPT",
    "Profile a trusted Python or ESM workload and estimate the benefit ceiling",
    {
      limit: {
        type: "string",
        description: "Show at most 1 to 1000 ranked functions",
      },
      "min-calls": {
        type: "string",
        description: "Only show functions called at least this often",
      },
    },
    profile,
  ],
};
