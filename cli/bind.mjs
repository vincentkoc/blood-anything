import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { sourceSnapshot, verifyFiles } from "./dependencies.mjs";
import { route, active } from "./route.mjs";
import { call } from "./deliver.mjs";
import { ensure } from "./system.mjs";
import { js, languageFor } from "./syntax.mjs";

export { call };

function warn(code) {
  process.emitWarning(
    code === "BLOOD_SHADOW_MISMATCH"
      ? "Blood shadow returned a different value"
      : "Blood shadow could not check this call",
    { code },
  );
}

// Only the consumer opts in. The original ESM module remains independently usable.
export async function bind(source, name, workspace, { onWarning = warn } = {}) {
  const path = realpathSync(source),
    dir = realpathSync(workspace);
  ensure(
    js(languageFor(path)),
    "bind requires a JavaScript or TypeScript module",
  );
  ensure(typeof onWarning === "function", "expected a warning handler");
  const snapshot = await sourceSnapshot(path);
  const mod = await import(pathToFileURL(path).href);
  verifyFiles(path, snapshot);
  ensure(
    Object.hasOwn(mod, name) && typeof mod[name] === "function",
    "missing named function export",
  );
  const original = mod[name];

  return function (...args) {
    const setting = route(dir);
    if (setting.mode === "original") return original(...args);
    function candidate() {
      const { target } = active(dir, setting);
      ensure(
        path === target.source &&
          target.function === name &&
          isDeepStrictEqual(target.snapshot, snapshot),
        "binding does not match the recorded export",
      );
      const [value] = call(dir, [args], setting.gate_id);
      ensure(
        isDeepStrictEqual(route(dir), setting),
        "route changed during call",
      );
      return value;
    }
    if (setting.mode === "native") return candidate();
    const expected = original(...args);
    let warning;
    try {
      if (!Object.is(candidate(), expected)) warning = "BLOOD_SHADOW_MISMATCH";
    } catch {
      warning = "BLOOD_SHADOW_ERROR";
    }
    if (warning) {
      try {
        onWarning(warning);
      } catch {
        // Logging must never change what the original caller receives.
        warn(warning);
      }
    }
    return expected;
  };
}
