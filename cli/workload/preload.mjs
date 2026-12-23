// Loaded with --import in the workload process, before its entry point.
import { registerHooks } from "node:module";
import { writeFileSync } from "node:fs";
import { readJson, ensure } from "../system.mjs";
import { parseFile, select } from "../syntax.mjs";
import { defaultExport, facadeHooks } from "./facade.mjs";
import { timer } from "./timing.mjs";
import { trace } from "./trace.mjs";

const file = process.env.BLOOD_WORKLOAD_CONFIG;
delete process.env.BLOOD_WORKLOAD_CONFIG;
let timing;
const capture = trace();
export function wrap(original, key) {
  ensure(typeof original === "function", "expected a named export");
  return timing ? timing.wrap(original, key) : new Proxy(original, capture);
}

if (file) {
  const { source, name, output, files, entries } = readJson(file);
  if (entries) {
    registerHooks(facadeHooks(files, import.meta.url));
    timing = timer(entries);
  } else {
    const subject = await parseFile(source, (p) => {
      select(p, name);
      return { names: [{ name, key: 0 }], hasDefault: defaultExport(p) };
    });
    registerHooks(facadeHooks([[source, subject]], import.meta.url));
  }
  let drained = false;
  process.on("beforeExit", () => {
    drained = true;
  });
  process.on("exit", (code) => {
    if (code !== 0 || !drained) return;
    writeFileSync(output, JSON.stringify((timing ?? capture).finish()), {
      flag: "wx",
      mode: 0o600,
    });
  });
}
