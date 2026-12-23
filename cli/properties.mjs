import { isDeepStrictEqual } from "node:util";
import { readJson, ensure } from "./system.mjs";
import { parseText, kids, field } from "./syntax.mjs";
import { numberValue, stringValue } from "./scalars.mjs";
import { load, locked, storeRecording } from "./workspace.mjs";

function only(node) {
  const children = kids(node);
  ensure(children.length === 1, "expected one property expression");
  return children[0];
}

function boolean(value) {
  ensure(typeof value === "boolean", "property must return a boolean");
  return value;
}

function compare(a, op, b) {
  if (["in", "not in"].includes(op)) {
    ensure(
      Array.isArray(b)
        ? b.every((v) => typeof v === typeof a)
        : typeof a === "string" && typeof b === "string",
      "mixed membership types",
    );
    return b.includes(a) === (op === "in");
  }
  ensure(!Array.isArray(a) && typeof a === typeof b, "mixed comparison types");
  if (op === "==") return a === b;
  if (op === "!=") return a !== b;
  // Python string comparisons order scalar values, not UTF-16 code units.
  const key = (x) =>
    typeof x === "string"
      ? Array.from(x, (c) =>
          c.codePointAt(0).toString(16).padStart(6, "0"),
        ).join("")
      : x;
  if (op === "<") return key(a) < key(b);
  if (op === ">") return key(a) > key(b);
  if (op === ">=") return key(a) >= key(b);
  if (op === "<=") return key(a) <= key(b);
  throw new Error("unsupported comparison " + op);
}

// Translate only the predicate grammar. No project expression is evaluated as code.
function predicate(node) {
  switch (node.type) {
    case "parenthesized_expression":
    case "expression_statement":
    case "module":
      return predicate(only(node));
    case "true":
      return () => true;
    case "false":
      return () => false;
    case "identifier": {
      const id = node.text;
      ensure(
        /^(?:result|a(?:0|[1-9][0-9]*))$/.test(id),
        "unknown property name",
      );
      return (args, result) => {
        if (id === "result") return result;
        const index = Number(id.slice(1));
        ensure(index < args.length, "unknown argument " + id);
        return args[index];
      };
    }
    case "integer":
    case "string": {
      const value =
        node.type === "integer"
          ? numberValue(node)
          : stringValue(node, "python");
      return () => value;
    }
    case "list":
    case "tuple": {
      const items = kids(node).map(predicate);
      return (...args) => items.map((fn) => fn(...args));
    }
    case "call": {
      ensure(
        field(node, "function")?.text === "len",
        "unsupported property call",
      );
      const value = predicate(only(field(node, "arguments")));
      return (...args) => {
        const s = value(...args);
        ensure(
          typeof s === "string" || Array.isArray(s),
          "len requires a string or list",
        );
        return Array.from(s).length;
      };
    }
    case "not_operator": {
      const read = predicate(only(node));
      return (...args) => !boolean(read(...args));
    }
    case "unary_operator": {
      ensure(
        field(node, "operator")?.text === "-",
        "unsupported unary property operator",
      );
      if (only(node).text === "2147483648") return () => -2147483648;
      const read = predicate(only(node));
      return (...args) => {
        const value = read(...args);
        ensure(typeof value === "number", "unary minus needs an integer");
        return -value;
      };
    }
    case "boolean_operator": {
      const left = predicate(field(node, "left")),
        right = predicate(field(node, "right"));
      const and = field(node, "operator").text === "and";
      return (...args) => {
        const a = boolean(left(...args)),
          b = boolean(right(...args));
        return and ? a && b : a || b;
      };
    }
    case "comparison_operator": {
      const terms = kids(node).map(predicate);
      const ops = node.childrenForFieldName("operators").map((n) => n.text);
      ensure(
        ops.length && terms.length === ops.length + 1,
        "invalid comparison",
      );
      return (...args) => {
        const values = terms.map((term) => term(...args));
        return ops
          .map((op, i) => compare(values[i], op, values[i + 1]))
          .every(Boolean);
      };
    }
    default:
      throw new Error("unsupported predicate: " + node.type);
  }
}

export async function evaluate(rules, rows, values, side) {
  ensure(
    rules &&
      typeof rules === "object" &&
      !Array.isArray(rules) &&
      Object.keys(rules).length,
    "expected named properties",
  );
  ensure(
    rows.length === values.length && rows.length > 0,
    "expected one result per call",
  );
  for (const [name, expression] of Object.entries(rules)) {
    ensure(
      name.trim() && typeof expression === "string" && expression.length <= 512,
      "expected named expressions up to 512 characters",
    );
    const verify = await parseText("python", expression, ({ root }) => {
      ensure(
        root.descendantsOfType("identifier").some((n) => n.text === "result"),
        "property must reference result",
      );
      return predicate(root);
    });
    for (const [i, args] of rows.entries()) {
      if (!boolean(verify(args, values[i])))
        return { property: name, side, args, result: values[i] };
    }
  }
  return null;
}

export async function freeze(dir, rules) {
  return locked(dir, async () => {
    const target = load(dir);
    ensure(!target.properties, "properties are already frozen");
    if (target.required_properties !== undefined)
      ensure(
        isDeepStrictEqual(rules, target.required_properties),
        "rules differ from the requested properties",
      );
    const problem = await evaluate(
      rules,
      target.rows,
      target.expected,
      "original",
    );
    if (problem) return { status: "FAIL", first_violation: problem };
    ensure(
      isDeepStrictEqual(load(dir).hashes, target.hashes),
      "workspace changed while checking properties",
    );
    storeRecording(dir, { ...target.meta, properties: rules }, target.baseline);
    return {
      status: "FROZEN",
      recorded: target.rows.length,
      properties: Object.keys(rules),
    };
  });
}

export const propertyCommands = {
  props: [
    "DIR RULES",
    "Validate and freeze scalar properties against the original",
    {},
    ([dir, file]) => freeze(dir, readJson(file)),
  ],
};
