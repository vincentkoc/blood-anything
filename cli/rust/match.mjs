import { field, kids } from "../syntax.mjs";
import { reject, numberValue } from "../scalars.mjs";

// A local scrutinee can be read repeatedly without duplicating an effect.
export function rustMatch(node, emit) {
  const subject = field(node, "value");
  if (subject?.type !== "identifier")
    reject(node, "match requires a local name");
  const value = emit(subject);
  function condition(pattern) {
    if (pattern.type === "or_pattern") {
      const terms = kids(pattern);
      if (terms.length !== 2) reject(pattern, "unsupported alternative");
      return "(" + terms.map(condition).join(" || ") + ")";
    }
    if (pattern.type === "range_pattern") {
      if (value.type !== "i64") reject(pattern, "expected integer range");
      const left = field(pattern, "left"),
        right = field(pattern, "right");
      const end = pattern.children.some((c) => c.type === "..=") ? "<=" : "<";
      const comparisons = [];
      if (left) comparisons.push(value.text + " >= " + numberValue(left));
      if (right)
        comparisons.push(value.text + " " + end + " " + numberValue(right));
      if (!comparisons.length) reject(pattern);
      return "(" + comparisons.join(" && ") + ")";
    }
    if (
      ![
        "negative_literal",
        "string_literal",
        "integer_literal",
        "boolean_literal",
      ].includes(pattern.type)
    )
      reject(pattern, "expected a scalar literal");
    const constant =
      pattern.type === "negative_literal"
        ? { type: "i64", text: String(numberValue(pattern)) }
        : emit(pattern);
    if (constant.type !== value.type) reject(pattern, "mismatched match types");
    return "(" + value.text + " == " + constant.text + ")";
  }
  const arms = kids(field(node, "body"));
  if (!arms.length || arms.length > 64)
    reject(node, "expected 1 to 64 match arms");
  let result;
  for (let i = arms.length - 1; i >= 0; i--) {
    const arm = arms[i];
    const pattern = field(arm, "pattern");
    if (arm.type !== "match_arm" || !pattern || field(pattern, "condition"))
      reject(arm, "unsupported match arm or guard");
    const expr = field(arm, "value");
    const then = emit(expr);
    if (!result) {
      if (pattern.text !== "_") reject(pattern, "expected final wildcard arm");
      result = then;
      continue;
    }
    if (result.type !== then.type || kids(pattern).length !== 1)
      reject(pattern, "unsupported match pattern or result");
    const test = condition(kids(pattern)[0]);
    result = {
      type: result.type,
      text:
        "(if " + test + " { " + then.text + " } else { " + result.text + " })",
    };
  }
  return result;
}
