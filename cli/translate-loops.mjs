// Loop and mutable assignment emitters shared by cli/translate.mjs.
import { field, js, kids } from "./syntax.mjs";
import { reject } from "./scalars.mjs";

const val = (text, type) => ({ text, type });
const int = (text) => val(text, "i64");
function only(node) {
  const items = kids(node);
  if (items.length !== 1) reject(node, "expected exactly one value");
  return items[0];
}
function required(node, name) {
  return field(node, name) ?? reject(node, "missing " + name);
}

export function mutatedNames(node) {
  const names = new Set();
  for (const stmt of node.descendantsOfType([
    "assignment",
    "assignment_expression",
    "assignment_statement",
    "augmented_assignment",
    "augmented_assignment_expression",
    "compound_assignment_expr",
    "update_expression",
    "inc_statement",
    "dec_statement",
  ])) {
    const lhs = field(stmt, "left") ?? field(stmt, "argument") ?? kids(stmt)[0];
    if (lhs?.type === "identifier") names.add(lhs.text);
    else if (lhs?.type === "expression_list" && kids(lhs).length === 1) {
      const onlyId = kids(lhs)[0];
      if (onlyId.type === "identifier") names.add(onlyId.text);
    }
  }
  return names;
}

export function emitAssign(emitter, stmt, env, indent, mode) {
  let target, op, rhs;
  if (mode === "update") {
    target = field(stmt, "argument") ?? kids(stmt)[0];
    const text = stmt.text.trim();
    op = text.endsWith("++") || text.startsWith("++") ? "+=" : "-=";
    if (stmt.type === "dec_statement") op = "-=";
    else if (stmt.type === "inc_statement") op = "+=";
    rhs = null;
  } else {
    target = required(stmt, "left");
    if (target.type === "expression_list") target = only(target);
    op = field(stmt, "operator")?.text ?? "=";
    rhs = required(stmt, "right");
  }
  if (target.type !== "identifier") reject(stmt, "expected one local variable");
  const existing = env.get(target.text);
  if (!existing) reject(stmt, "unknown local variable " + target.text);
  if (mode === "update") {
    if (existing.type !== "i64") reject(stmt, "update requires an integer");
    return (
      indent + existing.text + " = (" + existing.text + " " + op[0] + " 1)"
    );
  }
  const value = emitter.expression(rhs, env);
  if (value.type !== existing.type)
    reject(stmt, "type mismatch assigning " + target.text);
  if (op === "=") return indent + existing.text + " = " + value.text;
  if (existing.type === "str" && op === "+=")
    return (
      indent +
      existing.text +
      " = std.text.join([" +
      existing.text +
      ".clone(), " +
      value.text +
      '], "")'
    );
  if (existing.type === "i64" && ["+=", "-=", "*="].includes(op))
    return (
      indent +
      existing.text +
      " = (" +
      existing.text +
      " " +
      op[0] +
      " " +
      value.text +
      ")"
    );
  reject(stmt, "unsupported assignment operator " + op);
}

export function emitForLoop(emitter, stmt, env, result, depth, indent) {
  // Python: for i in range(stop) / range(start, stop)
  if (emitter.lang === "python") {
    const target = required(stmt, "left");
    const iterable = required(stmt, "right");
    const body = required(stmt, "body");
    if (target.type !== "identifier")
      reject(stmt, "expected one loop variable");
    if (
      iterable.type !== "call" ||
      field(iterable, "function")?.text !== "range"
    )
      reject(stmt, "only range() loops are supported");
    const args = kids(required(iterable, "arguments"));
    if (args.length < 1 || args.length > 2)
      reject(stmt, "range() needs 1 or 2 integer arguments");
    const start =
      args.length === 2 ? emitter.expression(args[0], env) : int("0");
    const stop = emitter.expression(args.at(-1), env);
    if (start.type !== "i64" || stop.type !== "i64")
      reject(stmt, "range() requires integer bounds");
    const iter = "i" + depth + "_" + emitter.bindingIndex++;
    const inner = new Map(env);
    inner.set(target.text, val(iter, "i64"));
    emitter.loopDepth++;
    try {
      const { lines } = emitter.block(
        body,
        inner,
        result,
        depth + 1,
        false,
        false,
      );
      return [
        indent + "for " + iter + " in " + start.text + ".." + stop.text + " {",
        ...lines,
        indent + "}",
      ];
    } finally {
      emitter.loopDepth--;
    }
  }
  // Rust: for i in start..stop / start..=stop
  if (emitter.lang === "rust") {
    const target = required(stmt, "pattern");
    const range = required(stmt, "value");
    const body = required(stmt, "body");
    if (target.type !== "identifier" || range.type !== "range_expression")
      reject(stmt, "only integer range loops are supported");
    const [lhs, rhs] = kids(range);
    if (!lhs || !rhs) reject(stmt, "range needs start and end bounds");
    const inclusive = range.text.includes("..=");
    const start = emitter.expression(lhs, env);
    const stop = emitter.expression(rhs, env);
    if (start.type !== "i64" || stop.type !== "i64")
      reject(stmt, "range requires integer bounds");
    const iter = "i" + depth + "_" + emitter.bindingIndex++;
    const inner = new Map(env);
    inner.set(target.text, val(iter, "i64"));
    emitter.loopDepth++;
    try {
      const { lines } = emitter.block(
        body,
        inner,
        result,
        depth + 1,
        false,
        false,
      );
      return [
        indent +
          "for " +
          iter +
          " in " +
          start.text +
          (inclusive ? "..=" : "..") +
          stop.text +
          " {",
        ...lines,
        indent + "}",
      ];
    } finally {
      emitter.loopDepth--;
    }
  }
  // Go: for cond { } or for init; cond; update { }
  if (emitter.lang === "go") {
    const body = required(stmt, "body");
    const named = kids(stmt).filter((n) => n !== body);
    const clause = named.find((n) => n.type === "for_clause");
    if (!clause && named.length === 1) {
      const cond = emitter.condition(named[0], env);
      emitter.loopDepth++;
      try {
        const { lines } = emitter.block(
          body,
          cond.scope,
          result,
          depth + 1,
          false,
          false,
        );
        return [indent + "while " + cond.text + " {", ...lines, indent + "}"];
      } finally {
        emitter.loopDepth--;
      }
    }
    if (!clause) reject(stmt, "unsupported Go loop form");
    const init = field(clause, "initializer");
    const condNode = field(clause, "condition");
    const update = field(clause, "update");
    if (!init || !condNode || !update)
      reject(stmt, "expected init, condition and update");
    const inner = new Map(env);
    const prefix = emitter.bindLocal(init, inner, result, depth, indent);
    const cond = emitter.condition(condNode, inner);
    const step = emitUpdateLine(emitter, update, inner, indent + "    ");
    emitter.loopDepth++;
    emitter.cForDepth++;
    try {
      const { lines } = emitter.block(
        body,
        cond.scope,
        result,
        depth + 1,
        false,
        false,
      );
      return [
        ...prefix,
        indent + "while " + cond.text + " {",
        ...lines,
        step,
        indent + "}",
      ];
    } finally {
      emitter.cForDepth--;
      emitter.loopDepth--;
    }
  }
  // JS/TS/C: for (init; cond; update) { }
  if (js(emitter.lang) || emitter.lang === "c") {
    const init = field(stmt, "initializer");
    const condNode = field(stmt, "condition");
    const update = field(stmt, "update") ?? field(stmt, "increment");
    const body = required(stmt, "body");
    if (!init || !condNode || !update)
      reject(stmt, "expected init, condition and update");
    const inner = new Map(env);
    const initStmt = init.type === "expression_statement" ? only(init) : init;
    const prefix = emitter.bindLocal(initStmt, inner, result, depth, indent);
    const condExpr =
      condNode.type === "expression_statement" ? only(condNode) : condNode;
    const cond = emitter.condition(condExpr, inner);
    const step = emitUpdateLine(emitter, update, inner, indent + "    ");
    emitter.loopDepth++;
    emitter.cForDepth++;
    try {
      const { lines } = emitter.block(
        body,
        cond.scope,
        result,
        depth + 1,
        false,
        false,
      );
      return [
        ...prefix,
        indent + "while " + cond.text + " {",
        ...lines,
        step,
        indent + "}",
      ];
    } finally {
      emitter.cForDepth--;
      emitter.loopDepth--;
    }
  }
  reject(stmt, "unsupported loop");
}

export function emitUpdateLine(emitter, node, env, indent) {
  if (
    ["update_expression", "inc_statement", "dec_statement"].includes(node.type)
  )
    return emitAssign(emitter, node, env, indent, "update");
  if (
    [
      "assignment_expression",
      "assignment_statement",
      "augmented_assignment_expression",
    ].includes(node.type)
  )
    return emitAssign(emitter, node, env, indent, "assign");
  reject(node, "unsupported loop update");
}
