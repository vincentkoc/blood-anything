import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { prepare, record } from "../workspace.mjs";
import { gate } from "../gate.mjs";
import { observe } from "../observe.mjs";
import { inspectFile } from "../plan.mjs";
import { save } from "../system.mjs";

export async function outcomeControls(base, check) {
  const source = join(base, "return.rs"),
    dir = join(base, "returns"),
    cases = join(base, "rows.json");
  const header = "pub fn check(n:i32) -> Result<i32,i32>";
  writeFileSync(source, header + "{ if n<0 { Err(7) } else { Ok(n) }}");
  save(cases, [[-1], [7]]);
  await prepare([source, "check", dir], { draft: true, cases });
  await record(dir);
  const port = join(dir, "port.blood");
  const original = readFileSync(port, "utf8");
  const run = () => gate(dir, { seed: 92, count: 3 });
  check("declared result", (await run()).status === "PASS");
  for (const [label, replacement, expected] of [
    ["wrong return tag", ".Ok(7)", { ok: 7 }],
    ["wrong error payload", ".Err(8)", { err: 8 }],
  ]) {
    writeFileSync(port, original.replace(".Err(7)", replacement));
    const result = await run();
    const first = result.first_mismatch;
    check(
      label,
      result.status === "FAIL" &&
        isDeepStrictEqual(first?.expected, { err: 7 }) &&
        isDeepStrictEqual(first?.actual, expected),
    );
  }
  const broken = join(base, "panic.rs");
  writeFileSync(broken, header + '{ let _ = n; panic!("exercise-stop") }');
  const { shape } = await inspectFile(broken, "check");
  let rejected = false;
  try {
    observe(broken, "check", [[1]], shape);
  } catch (error) {
    rejected =
      /panicked at/.test(error.message) &&
      error.message.includes("exercise-stop");
  }
  check("panic is never an error variant", rejected);
}
