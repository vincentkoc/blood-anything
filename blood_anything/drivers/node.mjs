import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [source, name, cases, token, resultType] = JSON.parse(readFileSync(0, "utf8"));
const fn = (await import(pathToFileURL(source).href))[name];
if (typeof fn !== "function") throw Error("expected a named function export");
// Function.length alone ignores rest parameters and everything after a default.
const signature = Function.prototype.toString.call(fn).split(/=>|\)/, 1)[0];
if (
  /\.\.\.|=/.test(signature) ||
  cases.some((args) => args.length !== fn.length)
)
  throw Error("wrong arity or unsupported signature");
const results = cases.map((args, index) => {
  try {
    const v = fn(...args);
    const okScalar =
      typeof v === "boolean" ||
      (typeof v === "string" && v.isWellFormed()) ||
      (Number.isInteger(v) &&
        !Object.is(v, -0) &&
        v >= -2147483648 &&
        v <= 2147483647);
    const okFloat =
      resultType === "f64" &&
      typeof v === "number" &&
      Number.isFinite(v) &&
      !Object.is(v, -0);
    const okVec =
      typeof resultType === "string" &&
      /^Vec<(i64|bool|str)>$/.test(resultType) &&
      Array.isArray(v);
    if (!okScalar && !okFloat && !okVec)
      throw Error("expected a portable scalar result");
    return v;
  } catch (error) {
    const input = JSON.stringify(args);
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      "original failed at case " +
        index +
        " with input " +
        (input.length > 240 ? input.slice(0, 240) + "…" : input) +
        ": " +
        detail.slice(0, 500),
    );
  }
});
process.stdout.write(token + JSON.stringify(results) + token);
