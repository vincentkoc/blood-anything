import { field, kids } from "../syntax.mjs";
import { reject } from "../scalars.mjs";
import { outcome } from "../outcomes.mjs";

// Payloads bind inside their arm only. Native match evaluates the receiver
// once, which also lets the source match directly on a private helper call.
export function variantMatch(node, value, env, fresh, emit) {
  const shape = outcome(value.type);
  if (!shape) return null;
  const option = shape.kind === "option";
  const required = new Set(option ? ["Some", "None"] : ["Ok", "Err"]);
  const arms = kids(field(node, "body"));
  if (arms.length !== 2) reject(node, "expected two exhaustive outcome arms");
  let result;
  const clauses = arms.map((arm) => {
    const pat = field(arm, "pattern");
    const scope = new Map(env);
    let label;
    {
      const parts =
        /^(?:(Option|Result)::)?(Some|None|Ok|Err)(?:\s*\(\s*([a-zA-Z_]\w*)\s*,?\s*\))?$/.exec(
          pat.text,
        );
      if (!parts) reject(pat, "expected an unguarded outcome pattern");
      const [, owner, tag, binding] = parts;
      if (
        (owner && owner.toLowerCase() !== shape.kind) ||
        !required.delete(tag) ||
        (tag === "None") !== (binding === undefined)
      )
        reject(pat, "unexpected outcome pattern");
      label = "." + tag;
      if (binding) {
        let symbol = "_";
        if (binding !== "_") {
          // Uppercase names can be patterns against a constant rather than a binding.
          if (
            !/^[a-z_]/.test(binding) ||
            ["true", "false"].includes(binding) ||
            kids(kids(pat)[0])[1]?.type !== "identifier"
          )
            reject(pat, "expected a simple outcome binding");
          symbol = fresh();
          scope.set(binding, { text: symbol, type: shape[tag.toLowerCase()] });
        }
        label += "(" + symbol + ")";
      }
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
