import { int32 } from "./contract.mjs";
import { field, kids, line } from "./syntax.mjs";
import { lengthEdges } from "./probes.mjs";

// All generated strings are Blood literals. A single dollar starts interpolation.
export function literal(text) {
  return JSON.stringify(text).replaceAll("$", "$$$$");
}

export function reject(node, reason = node.type) {
  throw new Error("cannot draft at line " + line(node) + ": " + reason);
}

export function stringValue(node, language) {
  const { text } = node;
  const quote = text[0];
  if (
    !["'", '"'].includes(quote) ||
    text.at(-1) !== quote ||
    text.startsWith(quote.repeat(3)) ||
    node.descendantsOfType(["interpolation", "template_substitution"]).length
  ) {
    reject(node, "expected a simple string literal");
  }
  let value = "";
  const escapes = new Map([
    ["n", "\n"],
    ["r", "\r"],
    ["t", "\t"],
    ["\\", "\\"],
    ['"', '"'],
    ["'", "'"],
  ]);
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] !== "\\") {
      value += text[i];
      continue;
    }
    const ch = text[++i];
    if (language === "ruby" && quote === "'" && !["\\", "'"].includes(ch))
      reject(node, "escaped single-quoted Ruby literal");
    if (!escapes.has(ch)) reject(node, "unsupported string escape");
    value += escapes.get(ch);
  }
  if (!value.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))
    reject(node, "unsupported string character");
  return value;
}

function decimal(node) {
  const text = ["integer_literal", "negative_literal"].includes(node.type)
    ? node.text.replace(/(?:i32|i64|usize)$/, "").replaceAll("_", "")
    : node.text;
  return /^-?(0|[1-9][0-9]*)$/.test(text) && int32(Number(text))
    ? Number(text)
    : null;
}

export function numberValue(node) {
  return (
    decimal(node) ?? reject(node, "expected a signed 32-bit decimal integer")
  );
}

export const vectorElement = (type) => /^Vec<(i64|str|bool)>$/.exec(type)?.[1];

export function floatLiteral(node) {
  const raw = node.text.replace(/f64$/, "");
  if (!/^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(raw))
    reject(node, "expected a decimal float");
  const value = Number(raw);
  if (!Number.isFinite(value) || Object.is(value, -0))
    reject(node, "expected a finite float other than -0");
  const text = String(value);
  return /[.e]/.test(text) ? text : text + ".0";
}

export const helpers = {
  divide_f64: `priv fn divide_f64(n: f64, d: f64) -> f64 {
    assert d != 0.0
    return n / d
}`,
  checked_index: `priv fn checked_index(i: i64) -> u64 {
    assert i >= 0
    return i.to_u64()
}`,
  relative_index: `priv fn relative_index(i: i64, size: u64) -> u64 {
    let offset = if i < 0 { size.to_i64() + i } else { i }
    assert offset >= 0
    return offset.to_u64()
}`,
  code_points: `priv fn code_points(text: str) -> i64 {
    let count: i64 = 0
    for cp in text.chars() { count += 1 }
    count
}`,
  utf16_units: `priv fn utf16_units(text: str) -> i64 {
    let count: i64 = 0
    for cp in text.chars() {
        count += (if cp >= 65536 { 2 } else { 1 })
    }
    count
}`,
  floor_div: `priv fn floor_div(n: i64, d: i64) -> i64 {
    let q = n / d
    let r = n % d
    if r != 0 && ((r < 0) != (d < 0)) { q - 1 } else { q }
}`,
  floor_mod: `priv fn floor_mod(n: i64, d: i64) -> i64 {
    let r = n % d
    if r != 0 && ((r < 0) != (d < 0)) { r + d } else { r }
}`,
  absolute: `priv fn absolute(x: i64) -> i64 {
    if x < 0 { -x } else { x }
}`,
};

function member(node) {
  if (node.type === "call" && field(node, "receiver"))
    return [field(node, "receiver"), field(node, "method")?.text];
  if (node.type === "call" || node.type === "call_expression")
    node = field(node, "function") ?? node;
  return [
    field(node, "object") ?? field(node, "operand") ?? field(node, "value"),
    (
      field(node, "property") ??
      field(node, "attribute") ??
      field(node, "field")
    )?.text,
  ];
}

function asLength(node) {
  const [receiver, method] = member(node);
  if (["length", "size", "len"].includes(method)) return receiver;
  if (method === "count" && receiver?.type === "call_expression") {
    const [text, operation] = member(receiver);
    if (operation === "chars") return text;
  }
  if (field(node, "function")?.text === "len" && field(node, "arguments"))
    return kids(field(node, "arguments"))[0];
}

function* targets(fn) {
  const index = (n) =>
    n?.type === "identifier"
      ? fn.params.findIndex((p) => p.name === n.text)
      : -1;
  function* strings(i, value) {
    if (i < 0 || value.length > 1024) return;
    yield [i, value];
    yield [i, value + "x"];
    yield [i, "x" + value];
    yield [i, Array.from(value).slice(0, -1).join("")];
  }
  function* comparison(arg, other) {
    const i = index(arg);
    const length = index(asLength(arg));
    if (i < 0 && length < 0) return;
    const value = decimal(other);
    if (value !== null) {
      if (i >= 0) yield [i, value];
      if (length >= 0)
        for (const text of lengthEdges(value)) yield [length, text];
    } else if (
      i >= 0 &&
      ["string", "interpreted_string_literal", "string_literal"].includes(
        other.type,
      )
    ) {
      try {
        yield* strings(i, stringValue(other, fn.language));
      } catch {
        /* A manual port may use other literals. */
      }
    }
  }
  if (fn.language === "rust") {
    for (const expr of fn.body.descendantsOfType("match_expression")) {
      const subject = field(expr, "value");
      for (const arm of kids(field(expr, "body"))) {
        const pattern = field(arm, "pattern");
        if (!pattern) continue;
        for (const item of pattern.descendantsOfType([
          "integer_literal",
          "negative_literal",
          "string_literal",
        ])) {
          if (item.parent.type !== "negative_literal")
            yield* comparison(subject, item);
        }
      }
    }
  }
  for (const node of fn.body.descendantsOfType([
    "comparison_operator",
    "binary_expression",
    "binary",
    "call",
    "call_expression",
  ])) {
    if (["call", "call_expression"].includes(node.type)) {
      let [arg, method] = member(node);
      if (!method || !field(node, "arguments")) continue;
      const args = kids(field(node, "arguments"));
      if (fn.language === "go" && arg?.text === "strings") arg = args.shift();
      const needle = args[0];
      if (
        needle &&
        ["string", "interpreted_string_literal", "string_literal"].includes(
          needle.type,
        )
      ) {
        try {
          yield* strings(index(arg), stringValue(needle, fn.language));
        } catch {
          /* Unsupported literals stay manual. */
        }
      }
      continue;
    }
    if (
      node.type !== "comparison_operator" &&
      !["<", ">", "<=", ">=", "==", "===", "!=", "!=="].includes(
        field(node, "operator")?.text,
      )
    )
      continue;
    const terms = kids(node);
    for (let i = 0; i + 1 < terms.length; i++) {
      yield* comparison(terms[i], terms[i + 1]);
      yield* comparison(terms[i + 1], terms[i]);
    }
  }
}

export function boundaries(fn) {
  const hints = new Map();
  for (const probe of targets(fn)) {
    hints.set(JSON.stringify(probe), probe);
    if (hints.size >= 1024) break;
  }
  return [...hints.values()];
}
