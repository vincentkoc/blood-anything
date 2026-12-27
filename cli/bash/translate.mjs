import { header } from "../contract.mjs";
import { helpers, literal, reject } from "../scalars.mjs";
import { field, kids } from "../syntax.mjs";

const comparisons = new Map(
  Object.entries({
    "-eq": "==",
    "-ne": "!=",
    "-lt": "<",
    "-le": "<=",
    "-gt": ">",
    "-ge": ">=",
  }),
);
const integer = (text) => ({ type: "i64", text });
const string = (text) => ({ type: "str", text });
const owned = (v) => (v.type === "str" && v.ref ? v.text + ".clone()" : v.text);
// The driver encodes scalar arguments as decimal integers and lowercase booleans.
function asString(value) {
  if (value.type === "str") return value;
  if (/^(true|false|-?\d+)$/.test(value.text))
    return string(literal(value.text));
  return string(`std.json.encode(${value.text})`);
}

function constant(text, node) {
  if (/^(true|false)$/.test(text)) return { type: "bool", text };
  if (/^(0|-?[1-9]\d*)$/.test(text) && Number.isSafeInteger(Number(text)))
    return integer(text);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))
    reject(node, "unsupported string character");
  return string(literal(text));
}

function join(parts) {
  if (!parts.length) return string('""');
  if (parts.length === 1) return parts[0];
  const strings = parts.map(asString);
  return {
    ...string(`std.text.join([${strings.map(owned).join(", ")}], "")`),
    parts: strings,
  };
}

function only(node) {
  const values = kids(node);
  if (values.length !== 1) reject(node, "expected one Bash expression");
  return values[0];
}

// Even a quoted, single echo argument can be consumed as an option.
const echoHelper = `priv fn bash_echo(value: str) -> str {
    if value.starts_with("-") && value != "-" && value.replace("n", "").replace("e", "").replace("E", "") == "-" {
        if value.contains("n") { return "" }
        return "\\n"
    }
    return std.text.join([value.clone(), "\\n"], "")
}`;

class BashEmitter {
  constructor({ types, result }) {
    this.args = types.map((type, i) => ({ type, text: "a" + i, ref: true }));
    this.result = result;
    this.locals = new Map();
    this.dependencies = new Set();
    this.lines = [];
    this.depth = 1;
    this.hasOutput = false;
    this.temp = 0;
  }

  emit(line) {
    this.lines.push("    ".repeat(this.depth) + line);
  }

  lookup(node, name) {
    const value = /^[1-9]\d*$/.test(name)
      ? this.args[Number(name) - 1]
      : this.locals.get(name);
    return value ?? reject(node, "unknown Bash parameter or local " + name);
  }

  expansion(node) {
    const match = node.text.match(
      /^\$(?:([1-9]|[A-Za-z_]\w*)|\{(#?)([1-9]\d*|[A-Za-z_]\w*)\})$/,
    );
    if (!match) reject(node, "unsupported Bash parameter expansion");
    const value = this.lookup(node, match[1] ?? match[3]);
    if (!match[2]) return value;
    this.dependencies.add(helpers.code_points);
    return integer(`code_points(${asString(value).text})`);
  }

  // Keep explicit parentheses and let Blood apply the shared arithmetic
  // precedence. Tree-sitter can group -x + y as a unary node over x + y.
  arithmetic(node) {
    if (node.type === "parenthesized_expression")
      return "(" + this.arithmetic(only(node)) + ")";
    if (node.type === "binary_expression") {
      const op = field(node, "operator")?.text;
      if (!["+", "-", "*", "/", "%"].includes(op))
        reject(node, "unsupported arithmetic operator");
      return (
        this.arithmetic(field(node, "left")) +
        " " +
        op +
        " " +
        this.arithmetic(field(node, "right"))
      );
    }
    if (node.type === "unary_expression") {
      const op = field(node, "operator")?.text;
      if (op !== "-" && op !== "+") reject(node, "unsupported unary operator");
      return (op === "-" ? "-" : "") + this.arithmetic(node.lastNamedChild);
    }
    return this.numeric(node, true);
  }

  numeric(node, bare = false) {
    const value =
      bare && ["word", "variable_name"].includes(node.type)
        ? this.lookup(node, node.text)
        : this.word(node);
    if (value.type !== "i64") reject(node, "expected a Bash integer");
    return value.text;
  }

  word(node) {
    switch (node.type) {
      case "simple_expansion":
      case "expansion":
        return this.expansion(node);
      case "arithmetic_expansion": {
        if (node.firstChild.type !== "$((") reject(node);
        const expr = only(node);
        return { ...integer("(" + this.arithmetic(expr) + ")"), expr };
      }
      case "string":
      case "concatenation":
        return join(kids(node).map((n) => this.word(n)));
      case "raw_string":
        return constant(node.text.slice(1, -1), node);
      case "string_content":
        return constant(
          node.text.replace(/\\([$\x60"\\\n])/g, (_, ch) =>
            ch === "\n" ? "" : ch,
          ),
          node,
        );
      case "unary_expression":
        if (!/^-\d+$/.test(node.text)) reject(node);
        return constant(node.text, node);
      case "number":
        return constant(node.text, node);
      case "extglob_pattern":
        // The Bash grammar also labels single-letter comparison words this way.
        if (!/^[\w.-]+$/.test(node.text))
          reject(node, "unsupported Bash glob pattern");
        return constant(node.text, node);
      case "word":
        if (/[?*\[\]{}~\\$]/.test(node.text))
          reject(node, "unsupported Bash glob or expansion");
        return constant(node.text, node);
      default:
        reject(node, "unsupported Bash word " + node.type);
    }
  }

  argument(node, split = true) {
    const value = this.word(node);
    if (
      split &&
      value.type === "str" &&
      ["simple_expansion", "expansion", "concatenation"].includes(node.type)
    )
      reject(node, "unquoted Bash string may split or glob");
    return value;
  }

  condition(node, double = false) {
    if (node.type === "test_command") {
      const bracket = node.firstChild.type;
      if (!["[", "[["].includes(bracket)) reject(node, "expected [ or [[");
      return this.condition(only(node), bracket === "[[");
    }
    if (node.type === "parenthesized_expression")
      return this.condition(only(node), double);
    if (node.type === "negated_command")
      return "!(" + this.condition(only(node)) + ")";
    const op = field(node, "operator")?.text ?? node.child(1)?.text;
    if (node.type === "unary_expression") {
      const operand = node.lastNamedChild;
      if (op === "!") return "!(" + this.condition(operand, double) + ")";
      if (op !== "-z" && op !== "-n")
        reject(node, "unsupported Bash unary test");
      return `(${asString(this.argument(operand, !double)).text} ${op === "-z" ? "==" : "!="} "")`;
    }
    if (node.type !== "list" && node.type !== "binary_expression")
      reject(node, "expected a Bash test");
    let left = field(node, "left") ?? node.firstNamedChild;
    const right = field(node, "right") ?? node.lastNamedChild;
    if (op === "&&" || op === "||") {
      return `(${this.condition(left, double)} ${op} ${this.condition(right, double)})`;
    }
    // [ ! "$a" = "$b" ] attaches the negation to the first operand.
    const negate =
      left.type === "unary_expression" && left.firstChild.type === "!";
    if (negate) left = left.lastNamedChild;
    let a,
      b,
      operator = comparisons.get(op);
    if (operator) {
      a = this.numeric(left, double);
      b = this.numeric(right, double);
    } else {
      if (!["=", "==", "!="].includes(op))
        reject(node, "unsupported Bash test " + op);
      operator = op === "=" ? "==" : op;
      const lhs = this.argument(left, !double);
      const rhs = this.argument(right);
      a = lhs.type === rhs.type ? lhs.text : asString(lhs).text;
      b = lhs.type === rhs.type ? rhs.text : asString(rhs).text;
    }
    return (negate ? "!" : "") + `(${a} ${operator} ${b})`;
  }

  assignment(node) {
    const name = field(node, "name")?.text;
    const op = node.child(1)?.type;
    if (
      node.type !== "variable_assignment" ||
      !/^[A-Za-z_]\w*$/.test(name ?? "") ||
      !["=", "+="].includes(op)
    )
      reject(node, "expected a scalar assignment");
    const rhs = field(node, "value");
    return { node, name, op, value: rhs ? this.word(rhs) : string('""') };
  }

  bind(text, value) {
    if (value.type === "str" && (value.ref || value.parts)) {
      this.emit(`let ${text} = ""`);
      for (const part of value.parts ?? [value])
        this.emit(`${text}.push(${part.text})`);
    } else {
      // Literal-only counters need a concrete type for compound updates.
      const annotation = value.type === "i64" ? ": i64" : "";
      this.emit(`let ${text}${annotation} = ${value.text}`);
    }
  }

  declare(command) {
    if (command.firstChild.type !== "local" || !kids(command).length)
      reject(command, "expected local bindings");
    // Bash expands all the arguments to local before creating any bindings.
    const assignments = kids(command).map((node) => this.assignment(node));
    for (const { node, name, op, value } of assignments) {
      if (this.locals.has(name) || op !== "=")
        reject(node, "expected a new local binding");
      const text = "v" + this.locals.size;
      this.locals.set(name, { text, type: value.type, ref: true });
      this.bind(text, value);
    }
  }

  assign({ node, name, op, value }) {
    const target = this.lookup(node, name);
    const id = target.text;
    if (target.type === "str") {
      const prefix = value.parts?.[0].text === id && op === "=";
      const append = op === "+=" || prefix;
      const next = prefix ? join(value.parts.slice(1)) : asString(value);
      let text = next.text;
      // Evaluate the complete RHS before changing a string it may reference.
      if (next.parts || (next.ref && (!append || text === id))) {
        text = "tmp" + this.temp++;
        this.bind(text, next);
      }
      this.emit(append ? `${id}.push(${text})` : `${id} = ${text}`);
      return;
    }
    if (op !== "=") reject(node, "Bash += appends text");
    if (value.type !== target.type) reject(node, "changing Bash local type");
    const expr = value.expr;
    const update = field(expr, "operator")?.text;
    if (
      expr?.type === "binary_expression" &&
      ["+", "-", "*"].includes(update) &&
      field(expr, "right").type !== "unary_expression" &&
      this.arithmetic(field(expr, "left")) === id
    ) {
      this.emit(`${id} ${update}= ${this.arithmetic(field(expr, "right"))}`);
      return;
    }
    this.emit(`${id} = ${value.text}`);
  }

  command(node, tail) {
    const [name, ...args] = kids(node);
    if (name.type !== "command_name")
      reject(node, "unsupported Bash command prefix");
    if (name.text === "return") {
      if (
        this.result !== "bool" ||
        args.length !== 1 ||
        !["0", "1"].includes(args[0].text)
      )
        reject(node, "expected return 0 or return 1 for bool");
      this.emit("return " + (args[0].text === "0"));
      return true;
    }
    const echo = name.text === "echo";
    if (!echo && name.text !== "printf")
      reject(node, "unsupported Bash command " + name.text);
    if (!echo && !["'%s'", '"%s"', "%s"].includes(args.shift()?.text))
      reject(node, "expected printf '%s'");
    const values = args.map((arg) => this.argument(arg));
    if (this.result === "i64") {
      if (!tail || values.length !== 1 || values[0].type !== "i64")
        reject(node, "expected a single final integer output");
      this.emit("return " + values[0].text);
      return true;
    }
    if (this.result !== "str")
      reject(node, "expected return 0 or return 1 for bool");
    this.hasOutput = true;
    if (echo && values.length === 1 && values[0].type === "str") {
      this.dependencies.add(echoHelper);
      this.emit(`output.push(bash_echo(${values[0].text}))`);
      return false;
    }
    if (
      echo &&
      values.length > 1 &&
      values[0].type === "str" &&
      !/^"[^-]/.test(values[0].text)
    )
      reject(node, "unsupported Bash echo options");
    for (const [i, v] of values.entries()) {
      if (echo && i) this.emit('output.push(" ")');
      for (const part of v.parts ?? [asString(v)])
        this.emit(`output.push(${part.text})`);
    }
    if (echo) this.emit('output.push("\\n")');
    return false;
  }

  nested(statements, tail) {
    const outer = this.locals;
    this.locals = new Map(outer);
    this.depth++;
    const returns = this.block(statements, tail);
    this.depth--;
    this.locals = outer;
    return returns;
  }

  branch(node, tail) {
    const [test, ...body] = kids(node);
    const clauses = body.filter((n) =>
      ["elif_clause", "else_clause"].includes(n.type),
    );
    const then = node.children.find((n) => n.type === "then");
    if (!then || body[0]?.startIndex < then.startIndex)
      reject(node, "expected a single Bash condition");
    const prefix = node.type === "if_statement" ? "if " : "} else if ";
    this.emit(prefix + this.condition(test) + " {");
    let returns = this.nested(
      body.slice(0, body.length - clauses.length),
      tail,
    );
    if (node.type === "elif_clause") return returns;
    for (const clause of clauses) {
      if (clause.type === "elif_clause") {
        returns = this.branch(clause, tail) && returns;
      } else {
        this.emit("} else {");
        returns = this.nested(kids(clause), tail) && returns;
      }
    }
    this.emit("}");
    return returns && clauses.at(-1)?.type === "else_clause";
  }

  block(statements, tail) {
    let returns = false;
    for (const [i, node] of statements.entries()) {
      if (returns) reject(node, "unreachable Bash statement");
      const last = tail && i === statements.length - 1;
      switch (node.type) {
        case "declaration_command":
          this.declare(node);
          break;
        case "variable_assignment":
          this.assign(this.assignment(node));
          break;
        case "if_statement":
          returns = this.branch(node, last);
          break;
        case "while_statement": {
          const [test, body] = kids(node);
          if (node.firstChild.type !== "while" || body?.type !== "do_group")
            reject(node, "expected a simple while loop");
          this.emit("while " + this.condition(test) + " {");
          this.nested(kids(body), false);
          this.emit("}");
          break;
        }
        case "command":
          returns = this.command(node, last);
          break;
        default:
          reject(node, "unsupported Bash statement " + node.type);
      }
    }
    return returns;
  }
}

export function translateBash(parsed, fn, contract, options = {}) {
  if (
    parsed.language !== "bash" ||
    fn.body?.type !== "compound_statement" ||
    fn.body.firstChild.type !== "{"
  )
    reject(fn.node, "expected a Bash function with a brace body");
  const unsupported = fn.node.descendantsOfType([
    "command_substitution",
    "process_substitution",
    "pipeline",
    "redirected_statement",
    "file_redirect",
    "heredoc_redirect",
    "herestring_redirect",
    "array",
    "subscript",
    "subshell",
    "&",
  ])[0];
  if (unsupported) reject(unsupported, "unsupported Bash " + unsupported.type);
  if (
    ![...contract.types, contract.result].every((t) =>
      ["i64", "str", "bool"].includes(t),
    )
  )
    reject(fn.node, "expected a scalar Bash contract");
  const emitter = new BashEmitter(contract);
  if (contract.result === "str") emitter.emit('let output = ""');
  const returns = emitter.block(kids(fn.body), true);
  if (contract.result === "str" && emitter.hasOutput)
    emitter.emit("return output");
  else if (!returns) reject(fn.node, "missing Bash result");
  const body =
    header(contract, options.symbolName) +
    " {\n" +
    emitter.lines.join("\n") +
    "\n}\n";
  const code = [...emitter.dependencies, body].join("\n\n");
  return options.details ? { code, type: contract.result } : code;
}
