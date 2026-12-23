import { ensure } from "../system.mjs";

export function wireType(type, result = false) {
  switch (type) {
    case "i32":
    case "i64":
      return "i64";
    case "bool":
      return "bool";
    case "String":
    case "&str":
      return "str";
    case "usize":
      if (result) return "i64";
  }
  throw new Error("unsupported Rust scalar: " + (type ?? "()"));
}

export function rustSignature(fn) {
  const parameters = fn.params.map((param) => param.type),
    output = fn.result;
  ensure(
    /^[A-Za-z_]\w*$/.test(fn.name),
    "use a Rust identifier without raw prefixes",
  );
  return {
    types: parameters.map((type) => wireType(type)),
    result: wireType(output, true),
    rust: { parameters, output },
  };
}
