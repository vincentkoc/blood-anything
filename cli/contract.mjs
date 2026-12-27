import { outcome, unpack } from "./outcomes.mjs";
import { rustSignature } from "./rust/types.mjs";
import { ensure, digest } from "./system.mjs";
import { isProxy } from "node:util/types";

export const minimum = -2147483648;
export const maximum = 2147483647;

const aliases = new Map();
for (const [name, keys] of Object.entries({
  bool: ["bool", "boolean"],
  i64: [
    "i64",
    "int",
    "int32",
    "int64",
    "number",
    "int32_t",
    "int64_t",
    "long",
    "long long",
  ],
  f64: ["f64", "double"],
  str: ["str", "string", "const char *", "const char*"],
  "Vec<i64>": ["Vec<i64>", "list[int]", "[]int", "number[]"],
  "Vec<str>": ["Vec<str>", "list[str]", "[]string", "string[]"],
  "Vec<bool>": ["Vec<bool>", "list[bool]", "[]bool", "boolean[]"],
  "Map<str, i64>": [
    "Map<str, i64>",
    "dict[str, int]",
    "map[string]int",
    "Record<string, number>",
  ],
  "Map<str, str>": [
    "Map<str, str>",
    "dict[str, str]",
    "map[string]string",
    "Record<string, string>",
  ],
  "Map<str, bool>": [
    "Map<str, bool>",
    "dict[str, bool]",
    "map[string]bool",
    "Record<string, boolean>",
  ],
  "Map<str, f64>": ["Map<str, f64>", "dict[str, float]", "map[string]float64"],
})) {
  for (const key of keys) aliases.set(key, name);
}

export function typeName(annotation) {
  const text = annotation
    ?.trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .replace(/\s*,\s*/g, ", ");
  const type = aliases.get(text);
  ensure(type, "unsupported scalar annotation: " + annotation?.trim());
  return type;
}

function parameters(text) {
  const fields = [];
  let start = 0,
    depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "<" || text[i] === "[") depth++;
    if (text[i] === ">" || text[i] === "]") depth--;
    if (text[i] === "," && depth === 0) {
      fields.push(text.slice(start, i));
      start = i + 1;
    }
  }
  return [...fields, text.slice(start)];
}

// Keep the two accepted spellings distinct. A source type must match its
// declaration even when another Rust type has the same wire representation.
function sourceSpelling(value) {
  return value
    .trim()
    .replace(/\s*([<>,&])\s*/g, "$1")
    .replace(/\s+/g, " ");
}

export function signature(fn, explicit) {
  const rust = fn.language === "rust" ? rustSignature(fn) : null;
  if (explicit !== undefined) {
    const parts = explicit.split("->");
    ensure(parts.length === 2, "use --types 'i64,bool->i64'");
    const fields = parameters(parts[0]);
    ensure(
      fields.length === fn.params.length,
      "signature arity differs from source",
    );
    if (
      rust &&
      fields.every(
        (value, i) =>
          sourceSpelling(value) === sourceSpelling(rust.rust.parameters[i]),
      ) &&
      sourceSpelling(parts[1]) === sourceSpelling(rust.rust.output)
    )
      return rust;
    const types = fields.map(typeName);
    const text = parts[1].trim().replace(/,\s*/g, ", ");
    const result = rust && outcome(text) ? text : typeName(text);
    if (rust)
      ensure(
        types.every((v, i) => v === rust.types[i]) && result === rust.result,
        "signature differs from Rust source",
      );
    if (!rust) {
      for (const [i, parameter] of fn.params.entries()) {
        if (parameter.type)
          ensure(
            typeName(parameter.type) === types[i],
            "signature differs from source argument " + (i + 1),
          );
      }
      if (fn.result)
        ensure(
          typeName(fn.result) === result,
          "signature differs from source result",
        );
    }
    return rust ?? { types, result };
  }
  if (rust) return rust;
  if (!fn.result || fn.params.some((p) => !p.type)) return null;
  return {
    types: fn.params.map((p) => typeName(p.type)),
    result: typeName(fn.result),
  };
}

export function header({ types, result }, symbol = "port") {
  const params = types.map((t, i) => "a" + i + ": " + t);
  return (
    (symbol === "port" ? "pub" : "priv") +
    " fn " +
    symbol +
    "(" +
    params.join(", ") +
    ") -> " +
    result
  );
}

export function int32(value) {
  return (
    Number.isInteger(value) &&
    !Object.is(value, -0) &&
    value >= minimum &&
    value <= maximum
  );
}

export function limits(range, types) {
  if (range == null) return [minimum, maximum];
  ensure(
    Array.isArray(range) &&
      range.length === 2 &&
      range.every(int32) &&
      range[0] <= range[1],
    "expected an inclusive signed 32-bit integer range",
  );
  ensure(
    !types || types.includes("i64") || types.includes("Map<str, i64>"),
    "--int-range requires an integer input",
  );
  return range;
}

export function restrictedIntegers(range) {
  const [low, high] = limits(range);
  return low !== minimum || high !== maximum;
}

// Only for local reports. Shared evidence discloses the restriction without the bounds.
export function rangeNotice(range) {
  return restrictedIntegers(range)
    ? " [integer inputs " + range.join("..") + "]"
    : "";
}

export function scalar(value, input = true) {
  if (typeof value === "boolean") return "bool";
  if (int32(value)) return "i64";
  if (
    typeof value === "string" &&
    value.isWellFormed() &&
    !(input && value.includes("\0"))
  )
    return "str";
  throw new Error(
    "expected a boolean, signed 32-bit integer or well-formed string" +
      (input ? " without NUL" : ""),
  );
}

export function mapElement(type) {
  return /^Map<str, (i64|str|bool|f64)>$/.exec(type)?.[1];
}

function plainRecord(value) {
  if (
    !value ||
    typeof value !== "object" ||
    isProxy(value) ||
    Array.isArray(value)
  )
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function matchesType(value, type, input = true) {
  if (type === "f64")
    return (
      typeof value === "number" &&
      Number.isFinite(value) &&
      !Object.is(value, -0)
    );
  const vec = /^Vec<(i64|bool|str)>$/.exec(type);
  if (vec) {
    if (!Array.isArray(value)) return false;
    const elem = vec[1];
    return value.every((item) => matchesType(item, elem, input));
  }
  const elem = mapElement(type);
  if (elem) {
    if (!plainRecord(value)) return false;
    return Reflect.ownKeys(value).every((key) => {
      if (key === "__proto__" || !matchesType(key, "str")) return false;
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field.enumerable && matchesType(field.value, elem, input);
    });
  }
  try {
    return scalar(value, input) === type;
  } catch {
    return false;
  }
}

function infer(values, input) {
  if (!plainRecord(values[0])) return scalar(values[0], input);
  // Empty maps carry no type information. A lone ok/err tag needs an explicit contract.
  const informative = values.some((value) => {
    if (!plainRecord(value)) return false;
    const keys = Object.keys(value);
    return (
      keys.length > 1 || (keys.length === 1 && !["ok", "err"].includes(keys[0]))
    );
  });
  if (informative) {
    for (const elem of ["i64", "bool", "str", "f64"]) {
      const type = "Map<str, " + elem + ">";
      if (values.every((v) => matchesType(v, type, input))) return type;
    }
  }
  throw new Error("expected a homogeneous map or an explicit map type");
}

export function inputs(rows, contract, range) {
  ensure(
    Array.isArray(rows) && rows.length > 0,
    "expected a nonempty array of argument arrays",
  );
  let types = contract?.types;
  const [lo, hi] = limits(range, types);
  for (const [i, row] of rows.entries()) {
    ensure(
      Array.isArray(row) && row.length > 0,
      "case " + i + ": expected a nonempty argument array",
    );
    types ??= row.map((v, j) =>
      plainRecord(v)
        ? infer(
            rows.map((r) => r?.[j]),
            true,
          )
        : scalar(v),
    );
    ensure(row.length === types.length, "case " + i + ": wrong arity");
    for (const [j, v] of row.entries()) {
      const actual =
        types[j] === "f64" ||
        types[j].startsWith("Vec<") ||
        mapElement(types[j])
          ? matchesType(v, types[j], true)
          : scalar(v) === types[j];
      ensure(
        actual,
        "case " + i + ", argument " + j + ": expected " + types[j],
      );
      if (range && (types[j] === "i64" || types[j] === "Map<str, i64>"))
        ensure(
          types[j] === "i64"
            ? v >= lo && v <= hi
            : Object.values(v).every((n) => n >= lo && n <= hi),
          "input outside recorded integer range [" + lo + ", " + hi + "]",
        );
    }
  }
  limits(range, types);
  return types;
}

export function results(values, size, expected) {
  ensure(
    Array.isArray(values) && size > 0 && values.length === size,
    "expected one result per call",
  );
  const kind = expected ?? infer(values, false);
  for (const value of values) {
    const payload = unpack(value, kind);
    if (payload)
      ensure(
        matchesType(payload.value, payload.type, false),
        "result type differs from " + kind,
      );
  }
  return kind;
}

// Version 1 workspaces use Python's JSON separators and ASCII escapes.
function encoded(value) {
  if (Array.isArray(value)) return "[" + value.map(encoded).join(", ") + "]";
  return JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

export const inputDigest = (rows) => digest(encoded(rows));

export function mapSamples(elem, lo, hi) {
  const [one, low, high] = {
    i64: [Math.max(lo, Math.min(hi, 0)), lo, hi],
    str: ["", "a", "🙂"],
    bool: [false, true, false],
    // Starter cases must survive the workspace's integer-only JSON reader.
    f64: [0, -1, 1],
  }[elem];
  return [{}, { a: one }, { "": low, 猫: high }];
}

export function samples({ types }, range) {
  const [lo, hi] = limits(range, types);
  const options = {
    bool: [false, true],
    str: ["", "a", "猫", "a b", "<&>", "a🙂", "e\u0301"],
    f64: [0, 1, -1, 0.5, 1.25],
    "Vec<i64>": [[], [0], [1, -1, 10]],
    "Vec<str>": [[], [""], ["a", "a🙂"]],
    "Vec<bool>": [[], [false], [true, false]],
    i64: [
      ...new Set(
        [0, 1, -1, 10, ...(range ? [lo, hi] : [])].filter(
          (n) => n >= lo && n <= hi,
        ),
      ),
    ],
  };
  const pools = types.map(
    (t) => options[t] ?? mapSamples(mapElement(t), lo, hi),
  );
  const rows = new Map();
  function add(row) {
    rows.set(JSON.stringify(row), row);
  }
  for (let i = 0; i < Math.max(...pools.map((p) => p.length)); i++)
    add(pools.map((p) => p[i % p.length]));
  for (let i = 0; i < 24; i++) {
    let n = i;
    const row = Array(pools.length);
    for (let j = pools.length - 1; j >= 0; j--) {
      row[j] = pools[j][n % pools[j].length];
      n = Math.floor(n / pools[j].length);
    }
    if (n > 0) break;
    add(row);
  }
  return Array.from(rows.values());
}
