import { shadowMismatch } from "./incidents.mjs";
import { inputs } from "./contract.mjs";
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
    code === "BLOOD_SHADOW_SAVE_FAILED"
      ? "Blood shadow mismatch could not be saved. Disable the route."
      : code === "BLOOD_SHADOW_MISMATCH"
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
    function validated() {
      const { target, report } = active(dir, setting);
      ensure(
        path === target.source &&
          target.function === name &&
          isDeepStrictEqual(target.snapshot, snapshot),
        "binding does not match the recorded export",
      );
      inputs([args], target, target.int_range);
      return report;
    }
    function candidate() {
      const [value] = call(dir, [args], setting.gate_id);
      ensure(
        isDeepStrictEqual(route(dir), setting),
        "route changed during call",
      );
      return value;
    }
    if (setting.mode === "native") {
      validated();
      return candidate();
    }
    function notify(code) {
      try {
        onWarning(code);
      } catch {
        warn(code);
      }
    }
    function incident(report, code, example) {
      try {
        shadowMismatch(
          dir,
          report,
          example,
          code === "BLOOD_SHADOW_MISMATCH" ? "shadow_mismatch" : "shadow_error",
        );
      } catch {
        code = "BLOOD_SHADOW_SAVE_FAILED";
      }
      notify(code);
    }
    let expected;
    try {
      expected = original(...args);
    } catch (error) {
      // Preserve the exact exception. Only a current, in-domain call can revoke this port.
      try {
        incident(validated(), "BLOOD_SHADOW_ERROR");
      } catch {
        notify("BLOOD_SHADOW_ERROR");
      }
      throw error;
    }
    let report;
    try {
      report = validated();
    } catch {
      notify("BLOOD_SHADOW_ERROR");
      return expected;
    }
    try {
      if (!Object.is(candidate(), expected))
        incident(
          report,
          "BLOOD_SHADOW_MISMATCH",
          setting.keep ? { args, expected } : undefined,
        );
    } catch {
      try {
        ensure(isDeepStrictEqual(route(dir), setting), "route changed");
        incident(validated(), "BLOOD_SHADOW_ERROR");
      } catch {
        notify("BLOOD_SHADOW_ERROR");
      }
    }
    return expected;
  };
}
