import { randomBytes } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { run, ensure } from "../system.mjs";
import { outcome } from "../outcomes.mjs";
import { wireType } from "./types.mjs";
import { encode, decode } from "./protocol.mjs";

const read = {
  i32: "i32::from_le_bytes(read(&mut input))",
  i64: "i64::from(i32::from_le_bytes(read(&mut input)))",
  bool: "read::<1>(&mut input)[0] == 1",
  String: "string(&mut input)",
  "&str": "string(&mut input)",
};
const append = {
  i64: 'output.extend_from_slice(&i32::try_from(answer).expect("outside signed 32-bit range").to_le_bytes());',
  bool: "output.push(u8::from(answer));",
  str: "output.extend_from_slice(&u32::try_from(answer.len()).unwrap().to_le_bytes());\n        output.extend_from_slice(answer.as_bytes());",
};

function observation(type) {
  const shape = outcome(type);
  if (!shape) return append[type];
  // A panic still aborts the process. Only ordinary returned values take this path.
  const arm = (variant, tag, kind) =>
    variant + "(answer) => { output.push(" + tag + "); " + append[kind] + " },";
  return (
    "match answer { " +
    (shape.kind === "option"
      ? "None => output.push(0), " + arm("Some", 1, shape.some)
      : arm("Ok", 0, shape.ok) + arm("Err", 1, shape.err)) +
    " }"
  );
}
function driver(name, shape) {
  ensure(/^[a-zA-Z_]\w*$/.test(name), "invalid Rust function name");
  ensure(shape?.rust, "Rust requires a declared scalar signature");
  const { parameters, output } = shape.rust;
  ensure(
    parameters.length === shape.types.length &&
      parameters.every((p, i) => wireType(p) === shape.types[i]) &&
      wireType(output, true) === shape.result,
    "Rust signature changed",
  );
  const args = parameters.map((p, i) => "let a" + i + " = " + read[p] + ";");
  const call = parameters.map(
    (p, i) => "a" + i + (p === "&str" ? ".as_str()" : ""),
  );
  return readFileSync(new URL("./observer.rs.in", import.meta.url), "utf8")
    .replace("/* ARGS */", args.join("\n        "))
    .replace("FUNCTION", name)
    .replace("CALL", call.join(", "))
    .replace("/* RESULT */", observation(shape.result));
}

export function rustDriver(source, name, shape, dir) {
  copyFileSync(source, join(dir, "subject.rs"));
  writeFileSync(join(dir, "observer.rs"), driver(name, shape));
  try {
    run(
      "rustc",
      [
        "--edition=2021",
        "-C",
        "overflow-checks=yes",
        "observer.rs",
        "-o",
        "observe",
      ],
      { cwd: dir, timeout: 120000 },
    );
  } catch (error) {
    if (
      /error\[E0658\]: .let\.\.\.else. statements are unstable/.test(
        error.message,
      )
    )
      throw new Error(
        "Rust let else requires rustc 1.65 or later. Select a compatible toolchain before recording.",
        { cause: error },
      );
    throw error;
  }
  return (rows) => {
    const nonce = randomBytes(16);
    const values = run(join(dir, "observe"), [], {
      cwd: dirname(source),
      input: encode(rows, nonce),
      quiet: true,
      timeout: 15000,
    });
    return decode(values, rows.length, shape.result, nonce);
  };
}
