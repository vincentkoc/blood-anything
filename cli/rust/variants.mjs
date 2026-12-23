import { projection } from "./projection.mjs";
import { field, kids, select } from "../syntax.mjs";
import { reject } from "../scalars.mjs";
import { outcome } from "../outcomes.mjs";

// Blood's postfix ? propagates the same absence or error. Avoid inferring
// a conversion when the failure payloads belong to different wire types.
export function propagate(node, value, result) {
  const inner = outcome(value.type),
    outer = outcome(result);
  if (!inner || !outer || inner.kind !== outer.kind || inner.err !== outer.err)
    reject(node, "? requires matching Option or Result error types");
  return { text: "(" + value.text + ")?", type: inner.some ?? inner.ok };
}

// Use the declared return slot. An untyped local or nested variant needs a hand port.
export function constructorValue(parsed, node, env, type, emit) {
  const shape = outcome(type);
  if (!shape) return null;
  const call = node.type === "call_expression";
  const name = call ? field(node, "function")?.text : node.text;
  const match = /^(?:(Option|Result)::)?(Ok|Err|Some|None)$/.exec(name);
  if (!match) return null;
  const [, owner, tag] = match;
  if (!owner && (env.has(tag) || select(parsed, tag, true)))
    reject(node, "shadowed Rust constructor");
  if (owner && owner.toLowerCase() !== shape.kind)
    reject(node, "unexpected Rust constructor");
  if (tag === "None" && !call && shape.kind === "option")
    return { text: ".None", type };
  const payload = shape[tag.toLowerCase()];
  const args = call ? kids(field(node, "arguments")) : [];
  if (!payload || args.length !== 1)
    reject(node, "unexpected Rust variant or arity");
  const value = emit(args[0]);
  if (value.type !== payload) reject(node, tag + " payload must be " + payload);
  return { text: "." + tag + "(" + value.text + ")", type };
}

// A variant check or fallback evaluates its receiver once. Rust evaluates the
// argument of unwrap_or eagerly, so only a local read or literal may be moved
// inside a match arm.
export function variantMethod(
  node,
  receiver,
  method,
  nodes,
  args,
  dependencies,
) {
  const shape = outcome(receiver.type);
  if (!shape) return null;
  const projected = projection(
    node,
    shape,
    receiver,
    method,
    args,
    dependencies,
  );
  if (projected) return projected;
  const option = shape.kind === "option";
  const present = option ? "Some" : "Ok";
  const missing = option ? "None" : "Err(_)";
  if (method === "unwrap_or") {
    const fallback = args[0];
    if (
      args.length !== 1 ||
      fallback.type !== (shape.some ?? shape.ok) ||
      ![
        "identifier",
        "boolean_literal",
        "integer_literal",
        "string_literal",
      ].includes(nodes[0].type)
    )
      reject(
        node,
        "unwrap_or needs a scalar literal or local of the same type",
      );
    return {
      type: fallback.type,
      text:
        "(match " +
        receiver.text +
        " { ." +
        present +
        "(payload) => payload, ." +
        missing +
        " => " +
        fallback.text +
        " })",
    };
  }
  const predicates = option ? ["is_some", "is_none"] : ["is_ok", "is_err"];
  const index = predicates.indexOf(method);
  if (args.length || index === -1)
    reject(node, "unsupported Rust outcome method " + method);
  return {
    type: "bool",
    text:
      "(" +
      receiver.text +
      " is ." +
      (index === 0 ? present + "(_)" : missing) +
      ")",
  };
}
