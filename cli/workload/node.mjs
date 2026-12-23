import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { ensure, run, save } from "../system.mjs";

export function nodeWorkload(script, output, source, name) {
  runWorkload(script, output, { source, name });
}
export function runWorkload(script, output, options) {
  const config = join(dirname(output), "trace.json");
  save(config, { ...options, output });
  run(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--import",
      new URL("./preload.mjs", import.meta.url).href,
      script,
    ],
    { timeout: 120000, env: { ...process.env, BLOOD_WORKLOAD_CONFIG: config } },
  );
  ensure(existsSync(output), "workload exited without a complete trace");
}
