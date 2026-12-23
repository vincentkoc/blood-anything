import { existsSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { ensure, run, save } from "../system.mjs";
import { js, languageFor } from "../syntax.mjs";

export function nodeWorkload(script, output, source, name) {
  ensure(
    js(languageFor(script)),
    "expected a JavaScript or TypeScript ESM workload",
  );
  ensure(
    realpathSync(script) !== source,
    "the workload must import the original from another file",
  );
  const config = join(dirname(output), "trace.json");
  save(config, { source, name, output });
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
