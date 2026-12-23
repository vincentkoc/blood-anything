import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { ensure } from "../system.mjs";
import { field, kids } from "../syntax.mjs";

export function defaultExport({ root }) {
  return kids(root).some(
    (node) =>
      node.type === "export_statement" &&
      (node.children.some((n) => n.type === "default") ||
        node
          .descendantsOfType("export_specifier")
          .some(
            (n) => (field(n, "alias") ?? field(n, "name"))?.text === "default",
          )),
  );
}

// Redirect external named imports. The subject itself keeps its original URL,
// relative imports and lexical bindings. No project file is rewritten.
export function facadeHooks(files, observer) {
  const mapped = new Map(),
    sources = new Map();
  for (const [path, { names, hasDefault }] of files) {
    const url = pathToFileURL(realpathSync(path)).href;
    ensure(!mapped.has(url), "workload selects the same source more than once");
    const alias = url + "#blood-capture-" + randomUUID();
    const spec = JSON.stringify(url);
    const source = [
      "import * as original from " + spec + ";",
      "import { wrap } from " + JSON.stringify(observer) + ";",
      "export * from " + spec + ";",
      ...(hasDefault ? ["export { default } from " + spec + ";"] : []),
    ];
    for (const [index, { name, key }] of names.entries()) {
      ensure(name && Number.isSafeInteger(key), "invalid workload target");
      const local = "wrapped" + index;
      source.push(
        "const " +
          local +
          "=wrap(original[" +
          JSON.stringify(name) +
          "]," +
          key +
          ");",
        "export { " + local + " as " + JSON.stringify(name) + " };",
      );
    }
    mapped.set(url, alias);
    sources.set(alias, source.join("\n"));
  }
  return {
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      const facade = mapped.get(result.url);
      if (!facade && result.url.startsWith("file:"))
        ensure(
          !mapped.has(result.url.split(/[?#]/, 1)[0]),
          "workload uses multiple module identities for a selected source",
        );
      if (!facade || !context.parentURL || context.parentURL === facade)
        return result;
      return { ...result, url: facade, format: "module" };
    },
    load(url, context, nextLoad) {
      if (!sources.has(url)) return nextLoad(url, context);
      return { format: "module", source: sources.get(url), shortCircuit: true };
    },
  };
}
