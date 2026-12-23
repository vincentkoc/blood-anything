import { field, kids, select } from "../syntax.mjs";
import { reject } from "../scalars.mjs";
import { outcome } from "../outcomes.mjs";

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
