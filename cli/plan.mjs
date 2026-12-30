import { lstatSync } from "node:fs";
import { scan } from "./analyze.mjs";
import { signature, header } from "./contract.mjs";
import { select, parseFile, classMethods } from "./syntax.mjs";
import { translate } from "./translate.mjs";
import { ensure, digest } from "./system.mjs";
import { boundaries } from "./scalars.mjs";

const hashes = new WeakMap();
function fingerprint(parsed) {
  if (!hashes.has(parsed)) hashes.set(parsed, digest(parsed.bytes));
  return hashes.get(parsed);
}

// Every entry point, including explicit hand ports, uses this same admission rule.
function inspect(parsed, name, explicit) {
  const fn = select(parsed, name);
  const shape = signature(fn, explicit);
  const hints = boundaries(fn);
  const common = {
    name,
    language: fn.language,
    arity: fn.params.length,
    shape,
    hints,
    sha256: fingerprint(parsed),
  };
  if (!shape)
    return {
      ...common,
      decision: "needs_types",
      reason: "supply --types or let convert infer from --cases",
    };
  try {
    return {
      ...common,
      code: translate(parsed, fn, shape),
      decision: "automatic",
      reason: "draft available, requires native comparison",
    };
  } catch (e) {
    return { ...common, decision: "manual", reason: e.message };
  }
}

export function inspectFile(path, name, explicit) {
  return parseFile(path, (p) => inspect(p, name, explicit));
}

export async function plan([path = "."], flags = {}, visit) {
  ensure(
    !flags.types || (flags.function && lstatSync(path).isFile()),
    "--types requires a file and --function",
  );
  const methods = [];
  const result = await scan(
    path,
    (row, fn, parsed) => {
      if (flags.function && row.name !== flags.function) return null;
      try {
        const data = inspect(parsed, row.name, flags.types);
        return {
          ...row,
          decision: data.decision,
          reason: data.reason,
          signature: data.shape ? header(data.shape) : null,
          probes: data.hints.length,
        };
      } catch (e) {
        return { ...row, decision: "outside_contract", reason: e.message };
      }
    },
    (name, parsed, generated) => {
      if (!generated)
        for (const m of classMethods(parsed))
          methods.push({ path: name, ...m });
      if (typeof visit === "function") visit(name, parsed, generated);
    },
    flags.maxFiles,
  );
  const entries = result.entries.filter(Boolean);
  for (const m of methods) {
    if (flags.function && m.name !== flags.function) continue;
    entries.push({
      ...m,
      params: [],
      risks: ["class method"],
      decision: "outside_contract",
      reason: "class method: plan classifies top-level functions only",
      signature: null,
      probes: 0,
    });
  }
  ensure(!flags.function || entries.length, "no matching top-level export");
  const counts = {};
  for (const row of entries)
    counts[row.decision] = (counts[row.decision] ?? 0) + 1;
  return { ...result, entries, counts };
}

export const typesOption = {
  type: "string",
  description:
    "Wire signature such as i64,bool->i64 or the exact Rust declaration",
};
export const planCommands = {
  plan: [
    "[ROOT]",
    "Classify automatic and manual ports without executing them",
    {
      function: {
        type: "string",
        description: "Select a top-level function or named export",
      },
      types: typesOption,
    },
    plan,
  ],
};
