import { ensure } from "../system.mjs";

export function wireType(type, result = false) {
  if (result) {
    const option = /^(?:std::option::)?Option\s*<\s*([^<>,]+)\s*>$/.exec(type);
    if (option) return "Option<" + payload(option[1]) + ">";
    const variant =
      /^(?:std::result::)?Result\s*<\s*([^<>,]+),\s*([^<>,]+)\s*>$/.exec(type);
    if (variant)
      return "Result<" + payload(variant[1]) + ", " + payload(variant[2]) + ">";
  }
  return leaf(type, result);
}
function payload(type) {
  return leaf(type.trim(), true);
}
function leaf(type, result) {
  if (result && /^&\s*'static\s+str$/.test(type)) return "str";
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
