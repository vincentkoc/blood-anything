import { field, kids } from "../syntax.mjs";
import { reject } from "../scalars.mjs";
import { outcome } from "../outcomes.mjs";

function patternFor(arm, kind, remaining) {
  const pattern = field(arm, "pattern");
  const parts = kids(pattern);
  if (
    kids(arm).length !== 2 ||
    parts.length !== 1 ||
    field(pattern, "condition")
  )
    reject(pattern, "expected an unguarded outcome pattern");
  const node = parts[0];
  const tuple = node.type === "tuple_struct_pattern";
  const variant = tuple ? field(node, "type") : node;
  const name = /^(?:(Option|Result)::)?(Some|None|Ok|Err)$/.exec(variant?.text);
  if (!name) reject(node, "expected a Rust outcome variant");
  const [, owner, tag] = name;
  if (
    (owner && owner.toLowerCase() !== kind) ||
    !remaining.delete(tag) ||
    (tag === "None") === tuple
  )
    reject(node, "unexpected outcome pattern");
  if (!tuple) return { tag };
  const payloads = kids(node).slice(1);
  // The wildcard is an anonymous token in the Rust grammar.
  const ignored = node.children.filter((c) => c.type === "_").length;
  if (ignored === 1 && payloads.length === 0) return { tag, binding: "_" };
  const first = payloads[0];
  if (
    ignored ||
    payloads.length !== 1 ||
    first.type !== "identifier" ||
    !/^[a-z_]\w*$/.test(first.text)
  )
    reject(node, "expected a simple outcome binding");
  return { tag, binding: first.text };
}

// Native match evaluates the receiver once, including a private helper call.
export function variantMatch(node, value, env, fresh, emit) {
  const shape = outcome(value.type);
  if (!shape) return null;
  const remaining = new Set(
    shape.kind === "option" ? ["Some", "None"] : ["Ok", "Err"],
  );
  const arms = kids(field(node, "body"));
  if (arms.length !== 2) reject(node, "expected two exhaustive outcome arms");
  let result;
  const clauses = arms.map((arm) => {
    const { tag, binding } = patternFor(arm, shape.kind, remaining);
    const scope = new Map(env);
    let label = "." + tag;
    if (binding) {
      const symbol = binding === "_" ? "_" : fresh();
      if (binding !== "_")
        scope.set(binding, { text: symbol, type: shape[tag.toLowerCase()] });
      label += "(" + symbol + ")";
    }
    const branch = emit(field(arm, "value"), scope);
    if (result !== undefined && branch.type !== result)
      reject(arm, "mismatched outcome arm results");
    result = branch.type;
    return label + " => " + branch.text;
  });
  return {
    type: result,
    text: "(match " + value.text + " { " + clauses.join(", ") + " })",
  };
}
