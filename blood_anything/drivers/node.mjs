import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [source, name, cases, token] = JSON.parse(readFileSync(0, "utf8"));
const fn = (await import(pathToFileURL(source).href))[name];
if (typeof fn !== "function") throw Error("expected a named function export");
// Function.length alone ignores rest parameters and everything after a default.
const signature = Function.prototype.toString.call(fn).split(/=>|\)/, 1)[0];
if (
  /\.\.\.|=/.test(signature) ||
  cases.some((args) => args.length !== fn.length)
)
  throw Error("wrong arity or unsupported signature");
const results = cases.map((args) => {
  const v = fn(...args);
  if (
    typeof v !== "boolean" &&
    (typeof v !== "string" || !v.isWellFormed()) &&
    !(
      Number.isInteger(v) &&
      !Object.is(v, -0) &&
      v >= -2147483648 &&
      v <= 2147483647
    )
  )
    throw Error("expected a portable scalar result");
  return v;
});
process.stdout.write(token + JSON.stringify(results) + token);
