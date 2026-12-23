import { realpathSync, lstatSync } from "node:fs";
import { relative, resolve } from "node:path";
import { otherExports } from "./surface.mjs";
import { order } from "./order.mjs";
import { plan } from "./plan.mjs";
import { ensure, digest } from "./system.mjs";
import { imports, resolveLocal } from "./dependencies.mjs";
import { js } from "./syntax.mjs";

export async function project([path = "."]) {
  ensure(lstatSync(path).isDirectory(), "project requires a directory");
  const root = realpathSync(path);
  const modules = new Map(),
    unhandled = [];
  const result = await plan([root], {}, (name, parsed, generated) => {
    const module = {
      path: name,
      language: parsed.language,
      sha256: digest(parsed.bytes),
      generated,
      refs: [],
    };
    if (!generated) {
      try {
        unhandled.push(
          ...otherExports(parsed).map((item) => ({ path: name, ...item })),
        );
        module.refs = imports(parsed);
      } catch (e) {
        module.issue = e.message;
      }
    }
    modules.set(name, module);
  });
  const edges = new Map(),
    unresolved = [];
  for (const [name, mod] of modules) {
    if (mod.generated) continue;
    const deps = new Set();
    if (mod.issue) unresolved.push({ path: name, reason: mod.issue });
    for (const ref of mod.refs) {
      const at = { path: name, line: ref.line };
      try {
        if (js(mod.language) && ref.spec?.startsWith("node:")) continue;
        const target = resolveLocal(resolve(root, name), ref);
        const id = target && relative(root, target);
        if (id && modules.has(id) && !modules.get(id).generated) {
          deps.add(id);
        } else if (ref.kind !== "member") {
          const reason = target
            ? "outside the scanned sources"
            : ref.kind === "dynamic"
              ? "computed import"
              : "external or unresolved import";
          unresolved.push({ ...at, reason });
        }
      } catch (e) {
        unresolved.push({ ...at, reason: e.message });
      }
    }
    edges.set(name, deps);
  }
  const steps = order(edges);
  const waves = new Map();
  for (const step of steps)
    for (const file of step.files) waves.set(file, step.wave);
  const entries = result.entries
    .map((e) => ({ ...e, wave: waves.get(e.path) }))
    .sort((a, b) => a.wave - b.wave);
  const sources = [...modules.values()].map(
    ({ path, language, sha256, generated }) => ({
      path,
      language,
      sha256,
      generated,
    }),
  );
  return {
    ...result,
    entries,
    steps,
    sources,
    unresolved,
    unhandled,
    scope:
      "Static file imports in supported sources. Review external dependencies and runtime wiring separately.",
  };
}

export const projectCommands = {
  project: [
    "[ROOT]",
    "Group local dependencies and cycles before migrating a project",
    {},
    project,
  ],
};
