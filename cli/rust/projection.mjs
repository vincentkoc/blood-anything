import { reject } from "../scalars.mjs";

// Give the constructor its complete result type even when a following method
// or ? provides no contextual type. Passing the fallback preserves Rust's
// eager ok_or argument evaluation.
const owned = (name, type) => (type === "str" ? name + ".clone()" : name);

export function projection(node, shape, receiver, method, args, dependencies) {
  let type, arms;
  if (method === "ok_or") {
    if (
      shape.kind !== "option" ||
      args.length !== 1 ||
      !["i64", "bool", "str"].includes(args[0].type)
    )
      reject(node, "ok_or requires one scalar error");
    type = "Result<" + shape.some + ", " + args[0].type + ">";
    arms =
      ".Some(v) => .Ok(" +
      owned("v", shape.some) +
      "), .None => .Err(" +
      owned("fallback", args[0].type) +
      ")";
  } else if (method === "ok" || method === "err") {
    if (shape.kind !== "result" || args.length)
      reject(node, "expected a Result projection without arguments");
    type = "Option<" + shape[method] + ">";
    const wanted = method === "ok" ? "Ok" : "Err";
    const other = method === "ok" ? "Err" : "Ok";
    arms =
      "." +
      wanted +
      "(v) => .Some(" +
      owned("v", shape[method]) +
      "), ." +
      other +
      "(_) => .None";
  } else return null;
  const name = [
    "project",
    method,
    shape.some ?? shape.ok,
    shape.err,
    args[0]?.type,
  ]
    .filter(Boolean)
    .join("_");
  const params =
    "value: " +
    receiver.type +
    (args.length ? ", fallback: " + args[0].type : "");
  dependencies.set(
    name,
    "priv fn " +
      name +
      "(" +
      params +
      ") -> " +
      type +
      " {\n    match value { " +
      arms +
      " }\n}",
  );
  return {
    text:
      name + "(" + [receiver, ...args].map((arg) => arg.text).join(", ") + ")",
    type,
  };
}
