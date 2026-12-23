import { realpathSync } from "node:fs";
import { js, languageFor } from "../syntax.mjs";
import { ensure } from "../system.mjs";

export function checkWorkload(script, source) {
  const language = languageFor(source);
  ensure(
    js(language) || language === "python",
    "--from-tests requires a Python, JavaScript or TypeScript source",
  );
  const runtime = languageFor(script);
  ensure(
    js(language) ? js(runtime) : !runtime || runtime === "python",
    "workload language must match the source runtime",
  );
  ensure(
    realpathSync(script) !== realpathSync(source),
    "use a separate workload script that imports the original",
  );
}
