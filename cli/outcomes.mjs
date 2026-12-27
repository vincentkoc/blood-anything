// This module is copied alongside standalone Node bindings. Keep it dependency-free.
export function outcome(type) {
  const option = /^Option<(i64|bool|str)>$/.exec(type);
  if (option) return { kind: "option", some: option[1] };
  const result = /^Result<(i64|bool|str), (i64|bool|str)>$/.exec(type);
  if (result) return { kind: "result", ok: result[1], err: result[2] };
  return null;
}

export function unpack(value, type) {
  const shape = outcome(type);
  if (!shape) return { value, type };
  if (shape.kind === "option")
    return value === null ? null : { value, type: shape.some };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const keys = Object.keys(value);
    const key = keys[0];
    if (keys.length === 1 && (key === "ok" || key === "err"))
      return { value: value[key], type: shape[key] };
  }
  throw new TypeError("expected exactly one ok or err payload");
}

function primitive(text, type) {
  if (type === "i64" && !/^-?(?:0|[1-9][0-9]*)$/.test(text))
    throw new TypeError("expected integral native output");
  const parsed = JSON.parse(text);
  if (type === "f64") {
    if (typeof parsed !== "number" || !Number.isFinite(parsed))
      throw new TypeError("expected finite float native output");
  }
  const vec = /^Vec<(i64|bool|str)>$/.exec(type);
  if (vec && !Array.isArray(parsed)) {
    throw new TypeError("expected array native output for " + type);
  }
  return parsed;
}

// Parse the tag before the payload so duplicate keys and rounded integer literals cannot pass.
export function nativeValue(line, type) {
  const shape = outcome(type);
  if (!shape) return primitive(line, type);
  if (shape.kind === "option")
    return line === "null" ? null : primitive(line, shape.some);
  const fields = /^\{"(ok|err)":([\s\S]+)\}$/.exec(line);
  if (!fields) throw new TypeError("expected a tagged native result");
  const [, tag, payload] = fields;
  return { [tag]: primitive(payload, shape[tag]) };
}
