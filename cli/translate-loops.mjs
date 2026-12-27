// Loop and mutable assignment emitters shared by cli/translate.mjs.
import { field, js, kids } from "./syntax.mjs";
import { reject, vectorElement } from "./scalars.mjs";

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
    return indent + existing.text + " " + op + " 1";
  }
  if (emitter.lang === "go" && vectorElement(existing.type) && op === "=") {
    const call = rhs.type === "expression_list" ? only(rhs) : rhs;
    if (
      call.type === "call_expression" &&
      field(call, "function")?.text === "append"
    ) {
      const args = kids(required(call, "arguments"));
      if (
        env.has("append") ||
        args.length !== 2 ||
        args[0].text !== target.text
      )
        reject(call, "expected append to the same local vector");
      return emitter.push(call, target, args[1], env, indent);
    }
  }
  const value = emitter.expression(rhs, env, existing.type);
  if (value.type !== existing.type)
    reject(stmt, "type mismatch assigning " + target.text);
  if (op === "=") {
    if (vectorElement(value.type) && value.binding)
      reject(stmt, "unsupported vector alias");
    return indent + existing.text + " = " + value.text;
  }
  if (existing.type === "str" && op === "+=")
    return indent + existing.text + ".push(" + value.text + ")";
  if (["i64", "f64"].includes(existing.type) && ["+=", "-=", "*="].includes(op))
    return indent + existing.text + " " + op + " " + value.text;
  reject(stmt, "unsupported assignment operator " + op);
}

export function emitForLoop(emitter, stmt, env, result, depth, indent) {
  const body = required(stmt, "body");
  const inner = new Map(env);
  function iterate(target, text, type) {
    if (target.type !== "identifier")
      reject(stmt, "expected one loop variable");
    const iter = "i" + depth + "_" + emitter.bindingIndex++;
    inner.set(target.text, val(iter, type));
    return [
      indent + "for " + iter + " in " + text + " {",
      ...emitter.loopBody(body, inner, result, depth),
      indent + "}",
    ];
  }
  function collection(target, iterable) {
    const xs = emitter.expression(iterable, env);
    const type = vectorElement(xs.type);
    if (!type) reject(iterable, "expected a vector");
    return iterate(target, xs.text, type);
  }
  function range(target, lhs, rhs, inclusive = false) {
    const start = lhs ? emitter.expression(lhs, env) : int("0");
    const stop = emitter.expression(rhs, env);
    if (start.type !== "i64" || stop.type !== "i64")
      reject(stmt, "range requires integer bounds");
    return iterate(
      target,
      start.text + (inclusive ? "..=" : "..") + stop.text,
      "i64",
    );
  }
  if (emitter.lang === "python") {
    const target = required(stmt, "left");
    const iterable = required(stmt, "right");
    if (field(stmt, "alternative")) reject(stmt, "unsupported loop else");
    if (
      iterable.type !== "call" ||
      field(iterable, "function")?.text !== "range"
    )
      return collection(target, iterable);
    const args = kids(required(iterable, "arguments"));
    if (args.length < 1 || args.length > 2)
      reject(stmt, "range() needs 1 or 2 integer arguments");
    return range(target, args.length === 2 ? args[0] : null, args.at(-1));
  }
  if (emitter.lang === "rust") {
    const target = required(stmt, "pattern");
    const iterable = required(stmt, "value");
    if (iterable.type !== "range_expression")
      return collection(target, iterable);
    const [lhs, rhs] = kids(iterable);
    if (!lhs || !rhs) reject(stmt, "range needs start and end bounds");
    return range(target, lhs, rhs, iterable.text.includes("..="));
  }
  if (js(emitter.lang) && stmt.type === "for_in_statement") {
    if (
      field(stmt, "operator")?.text !== "of" ||
      !["const", "let"].includes(field(stmt, "kind")?.text) ||
      stmt.children.some((n) => n.type === "await")
    )
      reject(stmt, "expected for-of");
    return collection(required(stmt, "left"), required(stmt, "right"));
  }

  let clause = stmt;
  if (emitter.lang === "go") {
    clause = kids(stmt).find((n) => n.id !== body.id);
    if (!clause) reject(stmt, "unsupported Go loop form");
    if (clause.type === "range_clause") {
      const names = kids(required(clause, "left"));
      if (
        names.length !== 2 ||
        names[0].text !== "_" ||
        !clause.children.some((n) => n.type === ":=")
      )
        reject(stmt, "expected for _, value := range vector");
      return collection(names[1], required(clause, "right"));
    }
    if (clause.type !== "for_clause") {
      const cond = emitter.condition(clause, env);
      return [
        indent + "while " + cond.text + " {",
        ...emitter.loopBody(body, cond.scope, result, depth),
        indent + "}",
      ];
    }
  } else if (!js(emitter.lang) && emitter.lang !== "c")
    reject(stmt, "unsupported loop");

  const init = field(clause, "initializer");
  const condNode = field(clause, "condition");
  const update = field(clause, "update") ?? field(clause, "increment");
  if (!init || !condNode || !update)
    reject(stmt, "expected init, condition and update");
  const initStmt = init.type === "expression_statement" ? only(init) : init;
  const prefix = emitter.bindLocal(initStmt, inner, result, depth, indent);
  const condExpr =
    condNode.type === "expression_statement" ? only(condNode) : condNode;
  const cond = emitter.condition(condExpr, inner);
  const step = emitUpdateLine(emitter, update, inner, "");
  return [
    ...prefix,
    indent + "while " + cond.text + " {",
    ...emitter.loopBody(body, cond.scope, result, depth, step),
    indent + "}",
  ];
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
