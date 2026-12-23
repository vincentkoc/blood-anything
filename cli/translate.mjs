import {
  constructorValue,
  propagate,
  variantMethod,
} from "./rust/variants.mjs";
import { variantMatch, bindVariant } from "./rust/variant-match.mjs";
import { rustMatch } from "./rust/match.mjs";
import { header, typeName, signature } from "./contract.mjs";
import { field, js, kids, select } from "./syntax.mjs";
import {
  helpers,
  literal,
  numberValue,
  reject,
  stringValue,
} from "./scalars.mjs";

const val = (text, type) => ({ text, type });
const str = (text) => val(text, "str");
const int = (text) => val(text, "i64");
const bool = (text) => val(text, "bool");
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
  if (left.type !== right.type) reject(node, "mixed comparison types");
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
    !(left.type === "i64" && ["<", ">", "<=", ">="].includes(op))
  )
    reject(node, "unsupported comparison " + op);
  return bool("(" + left.text + " " + op + " " + right.text + ")");
}

class Emitter {
  constructor(parsed) {
    this.parsed = parsed;
    this.lang = parsed.language;
    this.dependencies = new Map();
    this.active = new Set();
    this.symbols = new Map();
    this.bindingIndex = 0;
  }

  helper(name, args) {
    this.dependencies.set(name, helpers[name]);
    return int(name + "(" + args.join(", ") + ")");
  }

  binary(node, env) {
    const lhs = required(node, "left");
    const rhs = required(node, "right");
    const left = this.expression(lhs, env);
    const right = this.expression(rhs, env);
    const op = required(node, "operator").text;
    const join = (token) =>
      "(" + left.text + " " + token + " " + right.text + ")";
    if (left.type !== right.type) reject(node, "mixed operand types");
    if (left.type === "str" && op === "+")
      return str("std.text.join([" + left.text + ", " + right.text + '], "")');
    if (left.type === "bool" && ["and", "or", "&&", "||"].includes(op))
      return bool(join(["and", "&&"].includes(op) ? "&&" : "||"));
    if (left.type === "i64") {
      if (["+", "-", "*"].includes(op)) return int(join(op));
      if (["%", "/", "//"].includes(op)) {
        if (!/^-?[1-9][0-9]*$/.test(rhs.text))
          reject(node, "division needs a nonzero literal divisor");
        if (this.lang === "ruby" || (this.lang === "python" && op !== "/"))
          return this.helper(op === "%" ? "floor_mod" : "floor_div", [
            left.text,
            right.text,
          ]);
        if (["rust", "go"].includes(this.lang) || (js(this.lang) && op === "%"))
          return int(join(op));
        reject(node, "fractional division");
      }
    }
    return comparison(node, left, op, right, this.lang);
  }

  length(node, receiver) {
    if (receiver.type !== "str") reject(node, "expected a string");
    if (["go", "rust"].includes(this.lang))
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
      if (!receiver) reject(node, "unsupported call " + method);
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
      if (required(fn, "operand").text !== "strings") reject(node);
      receiver = nodes.shift();
      method = required(fn, "field").text;
    } else if (fn && ["member_expression", "attribute"].includes(fn.type)) {
      receiver = required(fn, "object");
      method = (field(fn, "attribute") ?? required(fn, "property")).text;
      if (js(this.lang) && receiver.text === "Math" && !env.has("Math")) {
        target = method;
        receiver = null;
      }
    } else reject(node);

    const args = nodes.map((n) => this.expression(n, env));
    const types = args.map((v) => v.type);
    const values = args.map((v) => v.text);
    const kinds = types.join(",");
    if (receiver) {
      const value = this.expression(receiver, env);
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
    const definition =
      fn?.type === "identifier" &&
      ["python", "rust", "go", "typescript"].includes(this.lang)
        ? select(this.parsed, target, true)
        : null;
    if (definition) {
      if (this.active.has(target)) reject(node, "recursive helper");
      const shape = signature(definition);
      if (!shape && this.lang !== "python")
        reject(node, "local helper needs a scalar signature");
      if (shape && shape.types.join(",") !== kinds)
        reject(node, "local helper argument types differ");
      const result = shape?.result ?? typeName(definition.result);
      const key = [target, ...types].join(":");
      if (!this.symbols.has(key)) {
        const symbol = "helper_" + this.symbols.size;
        this.symbols.set(key, symbol);
        this.dependencies.set(
          key,
          this.function(definition, { types, result }, symbol),
        );
      }
      return val(this.symbols.get(key) + "(" + values.join(", ") + ")", result);
    }
    if (
      target === "len" &&
      ["python", "go"].includes(this.lang) &&
      kinds === "str"
    )
      return this.length(node, args[0]);
    if (
      this.lang === "python" ||
      this.lang === "go" ||
      (js(this.lang) && fn?.type === "member_expression")
    ) {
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

  expression(node, env, expected) {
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
      case "parenthesized_expression":
      case "parenthesized_statements":
      case "argument_list":
      case "expression_list":
        return emit(only(node));
      case "identifier": {
        const value = env.get(node.text);
        if (!value) reject(node, "nonlocal name " + node.text);
        return value.type === "str" ? str(value.text + ".clone()") : value;
      }
      case "integer":
      case "number":
      case "integer_literal":
      case "int_literal":
        return int(String(numberValue(node)));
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
          return int("-2147483648");
        const value = emit(child);
        if (
          (op === "!" && value.type === "bool") ||
          (op === "-" && value.type === "i64")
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
          node.type === "conditional_expression"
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
        const a = branch(yes, condition.scope),
          b = branch(no, env);
        if (a.type !== b.type) reject(node, "incompatible conditional");
        return val(
          "(if " +
            condition.text +
            " { " +
            a.text +
            " } else { " +
            b.text +
            " })",
          a.type,
        );
      }
      case "call_expression":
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

  block(node, env, result, depth, implicit = false) {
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
          "short_var_declaration",
          "assignment",
          "let_declaration",
        ].includes(stmt.type)
      ) {
        let name, rhs;
        if (stmt.type === "let_declaration") {
          if (kids(stmt).some((n) => n.type === "mutable_specifier"))
            reject(stmt, "mutable local");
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
            output.push(
              indent + "let " + label + " = " + checked.text + " else {",
              ...this.block(fallback, new Map(env), result, depth + 1, false),
              indent + "}",
            );
            env = scope;
            continue;
          }
        } else if (stmt.type === "lexical_declaration") {
          const binding = only(stmt);
          name = required(binding, "name");
          rhs = required(binding, "value");
        } else {
          name = required(stmt, "left");
          if (name.type === "expression_list") name = only(name);
          rhs = required(stmt, "right");
        }
        if (name.type !== "identifier")
          reject(stmt, "expected one local variable");
        const value = this.expression(rhs, env);
        const local = "v" + depth + "_" + i;
        output.push(
          indent + "let " + local + ": " + value.type + " = " + value.text,
        );
        env.set(name.text, val(local, value.type));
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
        output.push(
          indent + "if " + condition.text + " {",
          ...this.block(
            yes,
            condition.scope,
            result,
            depth + 1,
            implicit && last,
          ),
        );
        if (no) {
          if (!last)
            reject(stmt, "unreachable statements after returning branches");
          output.push(
            indent + "} else {",
            ...this.block(no, new Map(env), result, depth + 1, implicit),
            indent + "}",
          );
          return output;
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
      const value = this.expression(returning ? only(stmt) : stmt, env, result);
      if (value.type !== result)
        reject(stmt, "return type " + value.type + " differs from " + result);
      output.push(indent + "return " + value.text);
      return output;
    }
    reject(rows.at(-1), "every path must return a value");
  }

  function(fn, contract, name) {
    if (fn.params.length !== contract.types.length)
      reject(fn.node, "wrong arity");
    const env = new Map(
      fn.params.map((param, i) => [
        param.name,
        val("a" + i, contract.types[i]),
      ]),
    );
    this.active.add(fn.name);
    const implicit =
      ["ruby", "rust"].includes(this.lang) ||
      (fn.node.type === "arrow_function" && fn.body.type !== "statement_block");
    const previous = this.returnType;
    this.returnType = contract.result;
    try {
      const code = this.block(fn.body, env, contract.result, 1, implicit);
      return header(contract, name) + " {\n" + code.join("\n") + "\n}";
    } finally {
      this.returnType = previous;
      this.active.delete(fn.name);
    }
  }
}

export function translate(parsed, fn, contract) {
  const emitter = new Emitter(parsed);
  const code = emitter.function(fn, contract, "port");
  return [...emitter.dependencies.values(), code].join("\n\n") + "\n";
}
