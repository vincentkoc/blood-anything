import { join } from "node:path";
import { readJson, scratch } from "../system.mjs";
import { js } from "../syntax.mjs";
import { runWorkload } from "./node.mjs";

export function profileESM(root, script, candidates, defaults) {
  const entries = [],
    files = new Map();
  for (const candidate of candidates) {
    const { path, language, name, line, risks } = candidate;
    if (
      !js(language) ||
      risks.some((risk) => !["loop", "exceptions"].includes(risk))
    )
      continue;
    const file = join(root, path);
    if (file === script) continue;
    if (!files.has(file))
      files.set(file, { names: [], hasDefault: defaults.has(path) });
    const key = entries.length;
    entries.push({ file, line, name });
    files.get(file).names.push({ name, key });
  }
  return scratch((dir) => {
    const output = join(dir, "profile.json");
    runWorkload(script, output, { entries, files: [...files] });
    const [elapsed, observed] = readJson(output);
    return { elapsed, entries: observed };
  });
}
