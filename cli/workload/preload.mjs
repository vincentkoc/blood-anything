// Loaded with --import in the workload process, before its entry point.
import { registerHooks } from "node:module";
import { writeFileSync } from "node:fs";
import { readJson, ensure } from "../system.mjs";
import { parseFile, select } from "../syntax.mjs";
import { defaultExport, facadeHooks } from "./facade.mjs";
import { trace } from "./trace.mjs";

const file = process.env.BLOOD_WORKLOAD_CONFIG;
delete process.env.BLOOD_WORKLOAD_CONFIG;
const capture = trace();
export function wrap(original) {
  ensure(typeof original === "function", "expected a named export");
  return new Proxy(original, capture);
}

if (file) {
  const { source, name, output } = readJson(file);
  const subject = await parseFile(source, (p) => {
    select(p, name);
    return { names: [{ name, key: 0 }], hasDefault: defaultExport(p) };
  });
  registerHooks(facadeHooks([[source, subject]], import.meta.url));

  let drained = false;
  process.on("beforeExit", () => {
    drained = true;
  });
  process.on("exit", (code) => {
    if (code !== 0 || !drained) return;
    writeFileSync(output, JSON.stringify(capture.finish()), {
      flag: "wx",
      mode: 0o600,
    });
  });
}
