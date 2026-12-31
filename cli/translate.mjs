import { mutatedNames, emitAssign, emitForLoop } from "./translate-loops.mjs";
import {
  constructorValue,
  propagate,
  variantMethod,
} from "./rust/variants.mjs";
import { variantMatch, bindVariant } from "./rust/variant-match.mjs";
import { wireType } from "./rust/types.mjs";
import { rustMatch } from "./rust/match.mjs";
import { translateBash } from "./bash/translate.mjs";
import { header, typeName, signature } from "./contract.mjs";
import { field, js, kids, select } from "./syntax.mjs";
import {
  floatLiteral,
  helpers,
  literal,
  numberValue,
  reject,
  stringValue,
  vectorElement,
} from "./scalars.mjs";

const val = (text, type) => ({ text, type });
const str = (text) => val(text, "str");
const int = (text) => val(text, "i64");
const bool = (text) => val(text, "bool");
const ownedText = (value) =>
  value.binding === "borrowed" ? value.text + ".clone()" : value.text;
const numeric = (type) => type === "i64" || type === "f64";

function promote(value, expected) {
  if (expected === "f64" && value.type === "i64" && /^-?\d+$/.test(value.text))
    return val(value.text + ".0", "f64");
  return value;
}

function floatCall(node, target, args) {
  const arity = target === "abs" ? 1 : 2;
  if (args.length !== arity || args.some((arg) => arg.type !== "f64"))
    reject(node, "expected f64 arguments for " + target);
  return val(
    "std.f64." + target + "(" + args.map((a) => a.text).join(", ") + ")",
    "f64",
  );
}

// Private helpers do not cross the wire. Keep public signature validation in contract.mjs.
function localType(language, type, result = false) {
  if (language === "rust") {
    if (type === "f64") return type;
    const vec = /^Vec<(i64|i32|String|bool)>$/.exec(type);
    if (vec) return "Vec<" + wireType(vec[1]) + ">";
    return wireType(type, result);
  }
  if (
    (language === "python" && type === "float") ||
    (language === "go" && type === "float64")
  )
    return "f64";
  return typeName(type);
}

function helperSignature(fn) {
  if (!["rust", "go", "python"].includes(fn.language)) return signature(fn);
  if (!fn.result || fn.params.some((p) => !p.type)) return null;
  return {
    types: fn.params.map((p) => localType(fn.language, p.type)),
    result: localType(fn.language, fn.result, true),
  };
}

const methods = {
  python: {
    startswith: "starts_with",
    endswith: "ends_with",
    replace: "replace",
  },
  javascript: {
    startsWith: "starts_with",
    endsWith: "ends_with",
    includes: "contains",
  },
  ruby: {
    "start_with?": "starts_with",
    "end_with?": "ends_with",
    "include?": "contains",
  },
  rust: {
    starts_with: "starts_with",
    ends_with: "ends_with",
    contains: "contains",
    replace: "replace",
  },
  go: {
    HasPrefix: "starts_with",
    HasSuffix: "ends_with",
    Contains: "contains",
    ReplaceAll: "replace",
  },
  c: {},
};

function only(node) {
  const items = kids(node);
  if (items.length !== 1) reject(node, "expected exactly one value");
  return items[0];
}

function required(node, name) {
  return field(node, name) ?? reject(node, "missing " + name);
}

function comparison(node, left, op, right, lang) {
  left = promote(left, right.type);
  right = promote(right, left.type);
  if (left.type !== right.type || vectorElement(left.type))
    reject(node, "unsupported comparison types");
  if (
    lang === "python" &&
    left.type === "str" &&
    ["in", "not in"].includes(op)
  ) {
    return bool(
      (op === "in" ? "" : "!") + right.text + ".contains(" + left.text + ")",
    );
  }
  if (js(lang) && ["===", "!=="].includes(op)) op = op.slice(0, 2);
  if (
    !["==", "!="].includes(op) &&
    !(numeric(left.type) && ["<", ">", "<=", ">="].includes(op))
  )
    reject(node, "unsupported comparison " + op);
  return bool("(" + left.text + " " + op + " " + right.text + ")");
}

class Emitter {
  constructor(parsed, options = {}) {
    this.parsed = parsed;
    this.lang = parsed.language;
    this.options = options;
    this.dependencies = new Map();
    this.active = new Set();
    this.symbols = new Map();
    this.bindingIndex = 0;
    this.loopSteps = [];
  }

  helper(name, args, type = "i64") {
    this.dependencies.set(name, helpers[name]);
    return val(name + "(" + args.join(", ") + ")", type);
  }

  // Parameters hold wire values, which stay inside signed 32 bits, and
  // bitwise results of such values do too. Locals may hold wider values
  // computed by +, - or *, and a mutated parameter may have been assigned one.
  cBitwiseSafe(node, env) {
    while (
      ["parenthesized_expression", "parenthesized_statements"].includes(
        node.type,
      )
    )
      node = only(node);
    if (node.type === "identifier") {
      const value = env.get(node.text);
      return (
        value?.binding === "parameter" &&
        !this.mutatedParameters?.has(node.text)
      );
    }
    if (
      [
        "number_literal",
        "integer_literal",
        "int_literal",
        "number",
        "integer",
      ].includes(node.type)
    )
      return true;
    if (node.type === "binary_expression") {
      const op = field(node, "operator")?.text;
      if (["&", "|", "^"].includes(op))
        return (
          this.cBitwiseSafe(required(node, "left"), env) &&
          this.cBitwiseSafe(required(node, "right"), env)
        );
    }
    return false;
  }

  binary(node, env) {
    const lhs = required(node, "left");
    const rhs = required(node, "right");
    let left = this.expression(lhs, env);
    let right = this.expression(rhs, env);
    left = promote(left, right.type);
    right = promote(right, left.type);
    const op = required(node, "operator").text;
    const join = (token) =>
      "(" + left.text + " " + token + " " + right.text + ")";
    if (left.type !== right.type) reject(node, "mixed operand types");
    if (left.type === "str" && op === "+")
      return str("std.text.join([" + left.text + ", " + right.text + '], "")');
    if (left.type === "bool" && ["and", "or", "&&", "||"].includes(op))
      return bool(join(["and", "&&"].includes(op) ? "&&" : "||"));
    if (["%", "/", "//"].includes(op) && Number(right.text) === 0)
      reject(node, "division needs a nonzero divisor");
    if (left.type === "f64") {
      if (["+", "-", "*"].includes(op)) return val(join(op), "f64");
      if (op === "/")
        return Number.isFinite(Number(right.text))
          ? val(join(op), "f64")
          : this.helper("divide_f64", [left.text, right.text], "f64");
    }
    if (left.type === "i64") {
      if (["+", "-", "*"].includes(op)) return int(join(op));
      if (this.lang === "c" && ["&", "|", "^"].includes(op)) {
        // Blood computes in i64, while C int arithmetic wraps at 32 bits.
        // Only operands that cannot overflow keep the C result.
        if (!this.cBitwiseSafe(lhs, env) || !this.cBitwiseSafe(rhs, env))
          reject(node, "C bitwise operand may overflow 32-bit int");
        return int(join(op));
      }
      if (["%", "/", "//"].includes(op)) {
        if (this.lang === "ruby" || (this.lang === "python" && op !== "/"))
          return this.helper(op === "%" ? "floor_mod" : "floor_div", [
            left.text,
            right.text,
          ]);
        if (
          ["rust", "go", "c"].includes(this.lang) ||
          (js(this.lang) && op === "%")
        )
          return int(join(op));
        reject(node, "fractional division");
      }
    }
    return comparison(node, left, op, right, this.lang);
  }

  length(node, receiver) {
    if (vectorElement(receiver.type))
      return int(receiver.text + ".len().to_i64()");
    if (receiver.type !== "str") reject(node, "expected a string");
    if (["go", "rust", "c"].includes(this.lang))
      return int(receiver.text + ".len().to_i64()");
    return this.helper(js(this.lang) ? "utf16_units" : "code_points", [
      receiver.text,
    ]);
  }

  call(node, env) {
    const list = field(node, "arguments");
    const nodes = list ? kids(list) : [];
    const fn = field(node, "function");
    if (
      field(node, "block") ||
      field(node, "optional_chain") ||
      field(fn, "optional_chain") ||
      field(node, "operator")?.text === "&."
    )
      reject(node);
    let receiver, method, target;
    if (this.lang === "ruby") {
      receiver = field(node, "receiver");
      method = required(node, "method").text;
      if (!receiver) target = method;
    } else if (js(this.lang) && node.type === "member_expression") {
      const raw = required(node, "object");
      if (required(node, "property").text !== "length") reject(node);
      return this.length(node, this.expression(raw, env));
    } else if (this.lang === "rust" && fn?.type === "field_expression") {
      receiver = required(fn, "value");
      method = required(fn, "field").text;
      if (
        method === "count" &&
        !nodes.length &&
        receiver.type === "call_expression"
      ) {
        const inner = required(receiver, "function");
        if (
          inner.type === "field_expression" &&
          required(inner, "field").text === "chars" &&
          !kids(required(receiver, "arguments")).length
        ) {
          const text = this.expression(required(inner, "value"), env);
          if (text.type === "str")
            return this.helper("code_points", [text.text]);
        }
      }
    } else if (fn?.type === "identifier") {
      target = fn.text;
    } else if (this.lang === "go" && fn?.type === "selector_expression") {
      const pkg = required(fn, "operand").text;
      method = required(fn, "field").text;
      if (
        pkg === "math" &&
        !env.has(pkg) &&
        ["Abs", "Min", "Max"].includes(method)
      )
        target = method.toLowerCase();
      else if (pkg === "strings") receiver = nodes.shift();
      else reject(node);
    } else if (fn && ["member_expression", "attribute"].includes(fn.type)) {
      receiver = required(fn, "object");
      method = (field(fn, "attribute") ?? required(fn, "property")).text;
      if (js(this.lang) && receiver.text === "Math" && !env.has("Math")) {
        target = method;
        receiver = null;
      }
    } else reject(node);

    const definition =
      target && (fn?.type === "identifier" || this.lang === "ruby")
        ? select(this.parsed, target, true)
        : null;
    const shape = definition ? helperSignature(definition) : null;
    const params =
      definition?.name === this.current.name
        ? this.current.types
        : shape?.types;
    const args = nodes.map((n, i) => this.expression(n, env, params?.[i]));
    if (
      !definition &&
      ["min", "max"].includes(target) &&
      args.some((a) => a.type === "f64")
    )
      for (const [i, arg] of args.entries()) args[i] = promote(arg, "f64");
    const types = args.map((v) => v.type);
    const values = args.map((v) => v.text);
    const kinds = types.join(",");
    if (receiver) {
      const value = this.expression(receiver, env);
      if (
        value.type === "f64" &&
        (this.lang === "rust" || this.lang === "ruby") &&
        (method === "abs" ||
          (this.lang === "rust" && ["min", "max"].includes(method)))
      )
        return floatCall(node, method, [
          value,
          ...args.map((a) => promote(a, "f64")),
        ]);
      if (this.lang === "rust" && vectorElement(value.type) && !args.length) {
        if (method === "len") return this.length(node, value);
        if (method === "clone") return val(value.text + ".clone()", value.type);
        if (method === "is_empty") return bool(value.text + ".is_empty()");
      }
      if (this.lang === "rust") {
        const called = variantMethod(
          node,
          value,
          method,
          args,
          this.dependencies,
        );
        if (called) return called;
      }
      if (this.lang === "rust" && !args.length && value.type === "str") {
        if (["clone", "to_owned", "to_string", "as_str"].includes(method))
          return value;
        if (method === "len") return this.length(node, value);
        if (method === "is_empty")
          return bool("(" + this.length(node, value).text + " == 0)");
      }
      if (
        this.lang === "ruby" &&
        ["length", "size"].includes(method) &&
        !args.length
      )
        return this.length(node, value);
      const mapping = methods[js(this.lang) ? "javascript" : this.lang];
      const mapped = Object.hasOwn(mapping, method) ? mapping[method] : null;
      if (value.type !== "str" || !mapped)
        reject(node, "unsupported method " + method);
      const code = value.text + "." + mapped + "(" + values.join(", ") + ")";
      if (mapped === "replace") {
        if (
          kinds !== "str,str" ||
          !["string", "interpreted_string_literal", "string_literal"].includes(
            nodes[0].type,
          ) ||
          !stringValue(nodes[0], this.lang)
        )
          reject(node, "replacement needs a nonempty literal search string");
        return str(code);
      }
      if (kinds === "str") return bool(code);
      reject(node, "invalid method arguments");
    }
    if (!target || env.has(target)) reject(node, "dynamic call");
    if (this.options.resolveExternal) {
      const ext = this.options.resolveExternal(target, types);
      if (ext) return val(ext.call + "(" + values.join(", ") + ")", ext.type);
    }
    if (definition) {
      if (this.active.has(target)) {
        if (
          this.current.name !== target ||
          !this.returnType ||
          (!definition.result && !this.current.hasBase)
        )
          reject(node, "cannot infer recursive helper signature");
        if (this.current.types.join(",") !== kinds)
          reject(node, "recursive helper argument types differ");
        return val(
          this.current.symbol + "(" + values.join(", ") + ")",
          this.returnType,
        );
      }
      if (!shape && !["python", "javascript", "ruby"].includes(this.lang))
        reject(node, "local helper needs a scalar signature");
      if (shape && shape.types.join(",") !== kinds)
        reject(node, "local helper argument types differ");
      const key = [target, ...types].join(":");
      if (!this.symbols.has(key)) {
        const symbol = "helper_" + this.symbols.size;
        this.symbols.set(key, symbol);
        const declaredResult =
          shape?.result ??
          (definition.result
            ? localType(this.lang, definition.result, true)
            : null);
        const emitted = this.function(
          definition,
          { types, result: declaredResult },
          symbol,
        );
        this.symbols.set(key + ":type", emitted.type);
        this.dependencies.set(key, emitted.code);
      }
      const result = this.symbols.get(key + ":type");
      return val(this.symbols.get(key) + "(" + values.join(", ") + ")", result);
    }
    if (
      target === "len" &&
      ["python", "go"].includes(this.lang) &&
      (kinds === "str" || vectorElement(kinds))
    )
      return this.length(node, args[0]);
    if (target === "strlen" && this.lang === "c" && kinds === "str")
      return this.length(node, args[0]);
    if (
      this.lang === "python" ||
      this.lang === "go" ||
      this.lang === "c" ||
      (js(this.lang) && fn?.type === "member_expression")
    ) {
      if (this.lang === "c" && ["fabs", "fmin", "fmax"].includes(target))
        return floatCall(
          node,
          target.slice(1),
          args.map((a) => promote(a, "f64")),
        );
      if (
        this.lang !== "c" &&
        ["abs", "min", "max"].includes(target) &&
        types.includes("f64")
      )
        return floatCall(node, target, args);
      if (["min", "max"].includes(target) && kinds === "i64,i64")
        return int("std.num." + target + "(" + values.join(", ") + ")");
      if (target === "abs" && kinds === "i64" && this.lang !== "go")
        return this.helper("absolute", values);
    }
    reject(node, "unsupported call " + target);
  }

  condition(node, env) {
    if (this.lang === "rust" && node.type === "let_condition") {
      const value = this.expression(required(node, "value"), env);
      const { label, scope } = bindVariant(
        required(node, "pattern"),
        value,
        env,
        () => "item_" + this.bindingIndex++,
      );
      return { text: value.text + " is " + label, scope };
    }
    const value = this.expression(node, env);
    if (value.type !== "bool") reject(node, "condition needs a boolean");
    return { text: value.text, scope: new Map(env) };
  }

  vector(node, env, expected) {
    let list = node;
    if (node.type === "composite_literal") {
      expected = typeName(required(node, "type").text);
      list = required(node, "body");
    }
    if (node.type === "macro_invocation") {
      if (required(node, "macro").text !== "vec") reject(node);
      list = kids(node).at(-1);
    }
    const elements = [];
    // Rust macro arguments are token trees. Only accept complete comma-separated values.
    let needValue = true;
    let negative = false;
    for (const child of list.children.slice(1, -1)) {
      if (["comment", "line_comment", "block_comment"].includes(child.type))
        continue;
      if (child.type === "," && !needValue) {
        needValue = true;
        continue;
      }
      if (
        child.type === "-" &&
        needValue &&
        !negative &&
        list.type === "token_tree"
      ) {
        negative = true;
        continue;
      }
      if (!needValue || !child.isNamed)
        reject(node, "expected a dense vector literal");
      const value = this.expression(
        child.type === "literal_element" ? only(child) : child,
        env,
      );
      if (negative) {
        if (value.type !== "i64" || Number(value.text) === 0)
          reject(child, "unsupported negative vector element");
        elements.push(int("-" + value.text));
        negative = false;
      } else elements.push(value);
      needValue = false;
    }
    if (negative) reject(node);
    const element = vectorElement(expected) ?? elements[0]?.type;
    const type = "Vec<" + element + ">";
    if (!vectorElement(type) || elements.some((v) => v.type !== element))
      reject(node, "expected a typed homogeneous vector");
    return val(
      elements.length
        ? "[" + elements.map((v) => v.text).join(", ") + "]"
        : "Vec.new<" + element + ">()",
      type,
    );
  }

  index(node, env) {
    const parts = kids(node);
    if (parts.length !== 2 || field(node, "optional_chain"))
      reject(node, "expected one index");
    const xs = this.expression(parts[0], env);
    const element = vectorElement(xs.type);
    const index = this.expression(parts[1], env);
    if (!element || index.type !== "i64")
      reject(node, "expected a vector and an integer index");
    let offset;
    if (/^\d+$/.test(index.text)) offset = index.text + "u64";
    else if (["python", "ruby"].includes(this.lang))
      offset = this.helper(
        "relative_index",
        [index.text, xs.text + ".len()"],
        "u64",
      ).text;
    else {
      if (Number(index.text) < 0) reject(node, "negative vector index");
      offset = this.helper("checked_index", [index.text], "u64").text;
    }
    return val(
      xs.text + "[" + offset + "]" + (element === "str" ? ".clone()" : ""),
      element,
    );
  }

  push(node, target, arg, env, indent) {
    const xs = env.get(target.text);
    const element = vectorElement(xs?.type);
    if (target.type !== "identifier" || !element || xs.binding !== "local")
      reject(node, "push requires a mutable local vector");
    const value = this.expression(arg, env, element);
    if (value.type !== element) reject(node, "wrong vector element type");
    return indent + xs.text + ".push(" + value.text + ")";
  }

  expression(node, env, expected, returning = false) {
    const emit = (child) => this.expression(child, env, expected);
    if (
      expected &&
      this.lang === "rust" &&
      ["identifier", "scoped_identifier", "call_expression"].includes(node.type)
    ) {
      const value = constructorValue(
        this.parsed,
        node,
        env,
        expected,
        (child) => this.expression(child, env),
      );
      if (value) return value;
    }
    switch (node.type) {
      case "condition_clause":
      case "parenthesized_expression":
      case "parenthesized_statements":
      case "argument_list":
      case "expression_list":
        return this.expression(only(node), env, expected, returning);
      case "array":
      case "list":
      case "array_expression":
      case "macro_invocation":
      case "composite_literal":
        return this.vector(node, env, expected);
      case "index_expression":
      case "subscript":
      case "subscript_expression":
      case "element_reference":
        return this.index(node, env);
      case "identifier": {
        const value = env.get(node.text);
        if (!value) reject(node, "nonlocal name " + node.text);
        return value.type === "str" ? str(value.text + ".clone()") : value;
      }
      case "float":
      case "float_literal":
      case "integer":
      case "number":
      case "number_literal":
      case "integer_literal":
      case "int_literal":
        if (/[.eE]|f64$/.test(node.text)) return val(floatLiteral(node), "f64");
        return promote(int(String(numberValue(node))), expected);
      case "boolean_literal":
        return bool(node.text);
      case "true":
      case "false":
        return bool(node.type);
      case "string":
      case "string_literal":
      case "interpreted_string_literal":
        return str(literal(stringValue(node, this.lang)));
      case "not_operator":
      case "unary_operator":
      case "unary_expression":
      case "unary": {
        const op =
          node.type === "not_operator"
            ? "!"
            : this.lang === "rust"
              ? node.firstChild.text
              : required(node, "operator").text;
        const child = only(node);
        if (op === "-" && child.text === "2147483648")
          return promote(int("-2147483648"), expected);
        const value = emit(child);
        if (
          op === "-" &&
          numeric(value.type) &&
          Number.isFinite(Number(value.text))
        ) {
          if (Number(value.text) === 0) reject(node, "negative zero");
          return val(
            value.text.startsWith("-") ? value.text.slice(1) : "-" + value.text,
            value.type,
          );
        }
        if (
          (op === "!" && value.type === "bool") ||
          (op === "-" && numeric(value.type))
        )
          return val("(" + op + value.text + ")", value.type);
        reject(node, "unsupported unary operation");
        break;
      }
      case "binary_expression":
      case "binary":
      case "binary_operator":
      case "boolean_operator":
        return this.binary(node, env);
      case "comparison_operator": {
        const terms = kids(node).map(emit);
        const ops = node.childrenForFieldName("operators");
        if (terms.length !== ops.length + 1 || !ops.length) reject(node);
        const parts = ops.map(
          (op, i) =>
            comparison(node, terms[i], op.text, terms[i + 1], this.lang).text,
        );
        return bool(
          parts.length === 1 ? parts[0] : "(" + parts.join(" && ") + ")",
        );
      }
      case "try_expression":
        if (this.lang !== "rust") reject(node);
        return propagate(
          node,
          this.expression(only(node), env),
          this.returnType,
        );
      case "match_expression": {
        if (this.lang !== "rust") reject(node);
        const subject = this.expression(required(node, "value"), env);
        const tagged = variantMatch(
          node,
          subject,
          env,
          () => "item_" + this.bindingIndex++,
          (expr, scope) => this.expression(expr, scope, expected),
        );
        return tagged ?? rustMatch(node, emit);
      }
      case "type_cast_expression": {
        const value = emit(required(node, "value"));
        if (
          this.lang !== "rust" ||
          value.type !== "i64" ||
          required(node, "type").text !== "i64"
        )
          reject(node, "only widening integer casts are supported");
        return value;
      }
      case "if_expression":
      case "conditional_expression":
      case "conditional":
      case "ternary_expression": {
        const [yes, test, no] =
          node.type === "conditional_expression" && this.lang === "python"
            ? kids(node)
            : ["consequence", "condition", "alternative"].map((k) =>
                required(node, k),
              );
        const condition = this.condition(test, env);
        const branch = (n, scope) =>
          node.type === "if_expression" &&
          ["block", "else_clause"].includes(n.type)
            ? branch(only(n), scope)
            : this.expression(n, scope, expected);
        // An untyped recursive ternary can derive its result from the base arm.
        const recursiveFirst =
          returning &&
          yes
            .descendantsOfType(["call", "call_expression"])
            .some(
              (call) =>
                (field(call, "function") ?? field(call, "method"))?.text ===
                this.current.name,
            );
        const first = recursiveFirst
          ? branch(no, env)
          : branch(yes, condition.scope);
        if (returning) {
          this.returnType ??= first.type;
          this.current.hasBase = true;
        }
        const a = recursiveFirst ? branch(yes, condition.scope) : first;
        const b = recursiveFirst ? first : branch(no, env);
        if (a.type !== b.type) reject(node, "incompatible conditional");
        return val(
          "(if " +
            condition.text +
            " { " +
            ownedText(a) +
            " } else { " +
            ownedText(b) +
            " })",
          a.type,
        );
      }
      case "call_expression":
        if (
          this.lang === "rust" &&
          field(node, "function")?.text === "Vec::new" &&
          !kids(required(node, "arguments")).length
        ) {
          const element = vectorElement(expected);
          if (!element) reject(node, "expected a typed empty vector");
          return val("Vec.new<" + element + ">()", expected);
        }
        return this.call(node, env);
      case "call":
      case "member_expression":
        return this.call(node, env);
      default:
        reject(node);
    }
  }

  statementList(node) {
    if (node.type === "else_clause") return this.statementList(only(node));
    if (
      [
        "block",
        "compound_statement",
        "statement_list",
        "statement_block",
        "body_statement",
        "then",
        "else",
      ].includes(node.type)
    ) {
      const body = kids(node);
      if (body.length === 1 && body[0].type === "statement_list")
        return kids(body[0]);
      return body;
    }
    return [node];
  }

  assign(stmt, env, indent, mode) {
    return emitAssign(this, stmt, env, indent, mode);
  }
  forLoop(stmt, env, result, depth, indent) {
    return emitForLoop(this, stmt, env, result, depth, indent);
  }
  loopBody(body, env, result, depth, step = null) {
    // Only the innermost loop owns a continue, even inside a lowered for.
    this.loopSteps.push(step);
    try {
      const { lines, returned, stopped } = this.block(
        body,
        env,
        result,
        depth + 1,
        false,
        false,
      );
      if (step && !returned && !stopped)
        lines.push("    ".repeat(depth + 1) + step);
      return lines;
    } finally {
      this.loopSteps.pop();
    }
  }

  bindLocal(stmt, env, result, depth, indent) {
    let name,
      rhs,
      annotation = field(stmt, "type");
    if (stmt.type === "let_declaration") {
      name = required(stmt, "pattern");
      rhs = required(stmt, "value");
      const fallback = field(stmt, "alternative");
      if (fallback) {
        if (this.lang !== "rust" || field(stmt, "type"))
          reject(stmt, "expected unannotated Rust let else");
        const checked = this.expression(rhs, env);
        const { label, scope } = bindVariant(
          name,
          checked,
          env,
          () => "item_" + this.bindingIndex++,
        );
        const { lines } = this.block(
          fallback,
          new Map(env),
          result,
          depth + 1,
          false,
          true,
        );
        for (const [k, v] of scope) env.set(k, v);
        return [
          indent + "let " + label + " = " + checked.text + " else {",
          ...lines,
          indent + "}",
        ];
      }
    } else if (
      stmt.type === "lexical_declaration" ||
      stmt.type === "variable_declaration" ||
      stmt.type === "var_declaration" ||
      stmt.type === "declaration"
    ) {
      const binding = field(stmt, "declarator") ?? only(stmt);
      annotation ??= field(binding, "type");
      name = field(binding, "declarator") ?? required(binding, "name");
      rhs = required(binding, "value");
    } else {
      name = required(stmt, "left");
      if (name.type === "expression_list") name = only(name);
      rhs = required(stmt, "right");
    }
    if (name.type !== "identifier") reject(stmt, "expected one local variable");
    if (stmt.type === "assignment" && env.has(name.text)) {
      return [this.assign(stmt, env, indent, "assign")];
    }
    let expected;
    const declared = annotation?.text.replace(/^:\s*/, "");
    if (
      declared &&
      (/^(?:Vec<|list\[|\[\]|.*\[\]$|f64$|double$|float64$)/.test(declared) ||
        (this.lang === "python" && declared === "float"))
    )
      expected = localType(this.lang, declared);
    if (
      !expected &&
      ((["array", "list"].includes(rhs.type) && !kids(rhs).length) ||
        (rhs.type === "macro_invocation" && !kids(kids(rhs).at(-1)).length) ||
        field(rhs, "function")?.text === "Vec::new")
    ) {
      const vectors = new Set(this.current.types.filter(vectorElement));
      if (vectorElement(result)) expected = result;
      else if (vectors.size === 1) expected = [...vectors][0];
    }
    const value = this.expression(rhs, env, expected);
    if (declared && expected && value.type !== expected)
      reject(stmt, "local type mismatch");
    if (vectorElement(value.type) && value.binding)
      reject(stmt, "unsupported vector alias");
    const local = "v" + depth + "_" + this.bindingIndex++;
    env.set(name.text, { ...val(local, value.type), binding: "local" });
    return [indent + "let " + local + ": " + value.type + " = " + value.text];
  }

  block(node, env, result, depth, implicit = false, mustReturn = true) {
    const rows = this.statementList(node);
    if (!rows.length) reject(node, "empty function or branch");
    const output = [];
    const indent = "    ".repeat(depth);
    for (const [i, raw] of rows.entries()) {
      const last = i === rows.length - 1;
      const stmt = raw.type === "expression_statement" ? only(raw) : raw;
      if (
        i === 0 &&
        depth === 1 &&
        stmt.type === "string" &&
        this.lang === "python"
      )
        continue;
      if (
        [
          "lexical_declaration",
          "variable_declaration",
          "var_declaration",
          "declaration",
          "short_var_declaration",
          "assignment",
          "let_declaration",
        ].includes(stmt.type)
      ) {
        output.push(...this.bindLocal(stmt, env, result, depth, indent));
        continue;
      }
      if (
        [
          "assignment_expression",
          "assignment_statement",
          "augmented_assignment",
          "augmented_assignment_expression",
          "compound_assignment_expr",
        ].includes(stmt.type)
      ) {
        output.push(this.assign(stmt, env, indent, "assign"));
        continue;
      }
      if (
        ["call_expression", "call"].includes(stmt.type) &&
        !(implicit && last)
      ) {
        const fn = field(stmt, "function");
        const target = field(fn, "object") ?? field(fn, "value");
        const method =
          field(fn, "property") ?? field(fn, "attribute") ?? field(fn, "field");
        const push =
          js(this.lang) || this.lang === "rust"
            ? "push"
            : this.lang === "python"
              ? "append"
              : null;
        if (
          !target ||
          method?.text !== push ||
          field(stmt, "optional_chain") ||
          field(fn, "optional_chain")
        )
          reject(stmt);
        output.push(
          this.push(
            stmt,
            target,
            only(required(stmt, "arguments")),
            env,
            indent,
          ),
        );
        continue;
      }
      if (
        ["update_expression", "inc_statement", "dec_statement"].includes(
          stmt.type,
        )
      ) {
        output.push(this.assign(stmt, env, indent, "update"));
        continue;
      }
      if (
        ["break_statement", "break_expression", "break"].includes(stmt.type)
      ) {
        if (!this.loopSteps.length) reject(stmt, "break outside loop");
        output.push(indent + "break");
        return { lines: output, returned: false, stopped: true };
      }
      if (
        [
          "continue_statement",
          "continue_expression",
          "continue",
          "next",
        ].includes(stmt.type)
      ) {
        if (!this.loopSteps.length || kids(stmt).length)
          reject(stmt, "expected an unlabeled continue inside a loop");
        const step = this.loopSteps.at(-1);
        if (step) output.push(indent + step);
        output.push(indent + "continue");
        return { lines: output, returned: false, stopped: true };
      }
      if (
        ["while_statement", "while_expression", "while"].includes(stmt.type)
      ) {
        const cond = this.condition(required(stmt, "condition"), env);
        const body = required(stmt, "body");
        output.push(
          indent + "while " + cond.text + " {",
          ...this.loopBody(body, cond.scope, result, depth),
          indent + "}",
        );
        continue;
      }
      if (
        ["for_statement", "for_expression", "for_in_statement"].includes(
          stmt.type,
        )
      ) {
        output.push(...this.forLoop(stmt, env, result, depth, indent));
        continue;
      }
      if (
        [
          "if",
          "if_expression",
          "if_statement",
          "if_modifier",
          "elsif",
          "elif_clause",
        ].includes(stmt.type)
      ) {
        if (
          field(stmt, "initializer") ||
          stmt.childrenForFieldName("alternative").length > 1
        )
          reject(stmt, "unsupported conditional scope");
        const condition = this.condition(required(stmt, "condition"), env);
        const yes = required(
          stmt,
          stmt.type === "if_modifier" ? "body" : "consequence",
        );
        const no = field(stmt, "alternative");
        const yesRes = this.block(
          yes,
          condition.scope,
          result,
          depth + 1,
          implicit && last,
          no ? mustReturn && last : false,
        );
        output.push(indent + "if " + condition.text + " {", ...yesRes.lines);
        if (no) {
          const noRes = this.block(
            no,
            new Map(env),
            result,
            depth + 1,
            implicit && last,
            mustReturn && last,
          );
          output.push(indent + "} else {", ...noRes.lines, indent + "}");
          if (yesRes.returned && noRes.returned) {
            if (!last)
              reject(stmt, "unreachable statements after returning branches");
            return { lines: output, returned: true };
          }
          continue;
        }
        output.push(indent + "}");
        continue;
      }
      const returning = [
        "return",
        "return_statement",
        "return_expression",
      ].includes(stmt.type);
      if (!returning && !(last && implicit)) reject(stmt);
      if (!last) reject(stmt, "unreachable statement after return");
      const value = this.expression(
        returning ? only(stmt) : stmt,
        env,
        this.returnType ?? undefined,
        true,
      );
      if (this.returnType === null) this.returnType = value.type;
      else if (value.type !== this.returnType)
        reject(
          stmt,
          "return type " + value.type + " differs from " + this.returnType,
        );
      this.current.hasBase = true;
      output.push(indent + "return " + ownedText(value));
      return { lines: output, returned: true };
    }
    if (mustReturn) reject(rows.at(-1), "every path must return a value");
    return { lines: output, returned: false };
  }

  function(fn, contract, name) {
    if (fn.params.length !== contract.types.length)
      reject(fn.node, "wrong arity");
    const mutated = mutatedNames(fn.body);
    this.mutatedParameters = mutated;
    const prelude = [];
    const env = new Map(
      fn.params.map((param, i) => {
        const type = contract.types[i];
        if (mutated.has(param.name)) {
          const local = "p" + i;
          prelude.push(
            "    let " +
              local +
              ": " +
              type +
              " = a" +
              i +
              (type === "str" || vectorElement(type) ? ".clone()" : ""),
          );
          return [param.name, { ...val(local, type), binding: "parameter" }];
        }
        return [
          param.name,
          {
            ...val("a" + i, type),
            binding: vectorElement(type) ? "borrowed" : "parameter",
          },
        ];
      }),
    );
    this.active.add(fn.name);
    const implicit =
      ["ruby", "rust"].includes(this.lang) ||
      (fn.node.type === "arrow_function" && fn.body.type !== "statement_block");
    const previous = {
      returnType: this.returnType,
      current: this.current,
      loopSteps: this.loopSteps,
    };
    this.current = {
      name: fn.name,
      symbol: name,
      types: contract.types,
      hasBase: false,
    };
    this.loopSteps = [];
    this.returnType = contract.result ?? null;
    try {
      const { lines } = this.block(
        fn.body,
        env,
        contract.result,
        1,
        implicit,
        true,
      );
      const resolved = this.returnType;
      if (!resolved) reject(fn.node, "cannot infer return type");
      return {
        code:
          header({ types: contract.types, result: resolved }, name) +
          " {\n" +
          [...prelude, ...lines].join("\n") +
          "\n}",
        type: resolved,
      };
    } finally {
      Object.assign(this, previous);
      this.active.delete(fn.name);
    }
  }
}

export function translate(parsed, fn, contract, options = {}) {
  if (parsed.language === "bash") {
    return translateBash(parsed, fn, contract, options);
  }
  const emitter = new Emitter(parsed, options);
  const symbol = options.symbolName ?? "port";
  const emitted = emitter.function(fn, contract, symbol);
  const code =
    [...emitter.dependencies.values(), emitted.code].join("\n\n") + "\n";
  return options.details ? { code, type: emitted.type } : code;
}
