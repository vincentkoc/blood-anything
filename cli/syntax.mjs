import { createRequire } from "node:module";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, basename } from "node:path";
import { ensure } from "./system.mjs";

const require = createRequire(import.meta.url);
const grammars = new Map();
const extensions = new Map(
  Object.entries({
    ".ts": "typescript",
    ".mts": "typescript",
    ".cts": "typescript",
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".py": "python",
    ".rb": "ruby",
    ".go": "go",
    ".rs": "rust",
    ".c": "c",
    ".sh": "bash",
    ".bash": "bash",
  }),
);
const ignore = new Set([
  "node_modules",
  "dist",
  "vendor",
  "target",
  "build",
  "coverage",
  "__pycache__",
  "generated",
  "third_party",
  "out",
  "venv",
  "site-packages",
]);
let loading;

export const languageFor = (path) => extensions.get(extname(path));
export const field = (node, name) => node?.childForFieldName(name);
export const kids = (node) =>
  node.namedChildren.filter(
    (n) => !["comment", "line_comment", "block_comment"].includes(n.type),
  );
export const line = (node) => node.startPosition.row + 1;
export const js = (lang) => lang === "javascript" || lang === "typescript";

export const sourceName = (name) => !name.startsWith(".") && !ignore.has(name);

export function* files(root) {
  const stat = lstatSync(root);
  if (stat.isSymbolicLink()) return;
  if (stat.isFile()) {
    if (
      languageFor(root) &&
      !/\.(?:d\.(?:m?ts)|min\.m?js|bundle\.m?js|generated\.\w+)$|_pb2(?:_grpc)?\.py$/.test(
        root,
      )
    )
      yield root;
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(root).sort()) {
    if (sourceName(name)) yield* files(join(root, name));
  }
}

async function makeParser(language) {
  loading ??= import("@vscode/tree-sitter-wasm").then(
    async ({ default: wasm }) => {
      await wasm.Parser.init();
      return wasm;
    },
  );
  const { Parser, Language } = await loading;
  const grammarName = language === "c" ? "cpp" : language;
  if (!grammars.has(grammarName)) {
    grammars.set(
      grammarName,
      Language.load(
        require.resolve(
          "@vscode/tree-sitter-wasm/wasm/tree-sitter-" + grammarName + ".wasm",
        ),
      ),
    );
  }
  const grammar = await grammars.get(grammarName);
  const parser = new Parser();
  parser.setLanguage(grammar);
  return parser;
}

export async function parseFile(path, inspect) {
  const language = languageFor(path);
  ensure(language, "unsupported file extension: " + extname(path));
  const stat = lstatSync(path);
  ensure(
    stat.isFile() && stat.size <= 4 * 1024 * 1024,
    "expected a regular source file of at most 4 MiB",
  );
  const bytes = readFileSync(path);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return parseText(language, text, inspect, path, bytes);
}

// Go inserts a semicolon at a line break after a token that can end an
// operand. Tree-sitter treats that break as whitespace inside call
// arguments, so reject breaks that would end the operand early.
const GO_KEYWORDS = new Set([
  "break",
  "case",
  "chan",
  "const",
  "continue",
  "default",
  "defer",
  "else",
  "fallthrough",
  "for",
  "func",
  "go",
  "goto",
  "if",
  "import",
  "interface",
  "map",
  "package",
  "range",
  "return",
  "select",
  "struct",
  "switch",
  "type",
  "var",
]);
const GO_SEMICOLON_KEYWORDS = new Set([
  "break",
  "continue",
  "fallthrough",
  "return",
]);
const GO_STATEMENT_LISTS = new Set([
  "source_file",
  "block",
  "statement_list",
  "field_declaration_list",
  "interface_type",
  "const_declaration",
  "var_declaration",
  "var_spec_list",
  "type_declaration",
]);
function goEndsOperand(leaf) {
  const text = leaf.text;
  if (text === "++" || text === "--") return true;
  if (/^(?:int|float|imaginary|rune)_literal$/.test(leaf.type)) return true;
  if (GO_KEYWORDS.has(text)) return GO_SEMICOLON_KEYWORDS.has(text);
  return /[\p{L}\p{N}_)\]}"'`]$/u.test(text);
}
function goEndsStatement(leaf) {
  for (let n = leaf; n; n = n.parent) {
    if (n.endIndex !== leaf.endIndex) return false;
    if (n.isNamed && n.parent && GO_STATEMENT_LISTS.has(n.parent.type))
      return true;
  }
  return false;
}
function goLineBreaksKeepOperand(node) {
  const leaves = [];
  const walk = (n) => {
    if (n.childCount === 0) {
      if (n.type !== "comment") leaves.push(n);
    } else for (const c of n.children) walk(c);
  };
  walk(node);
  for (let i = 1; i < leaves.length; i++) {
    const a = leaves[i - 1];
    if (
      leaves[i].startPosition.row > a.endPosition.row &&
      goEndsOperand(a) &&
      !goEndsStatement(a)
    )
      return false;
  }
  return true;
}

// A line break around an allocation can still end an enclosing call
// early, as in consume(new(1) followed by a newline.
function goAllocationStatementsKeepLineBreaks(root) {
  const checked = new Set();
  for (const call of root.descendantsOfType("call_expression")) {
    if (field(call, "function")?.text !== "new") continue;
    // Climb to the top-level declaration so calls around function literals
    // are checked too.
    let node = call;
    while (node.parent && node.parent.type !== "source_file")
      node = node.parent;
    // Walk each declaration once, however many allocations it has.
    const key = node.startIndex + ":" + node.endIndex;
    if (checked.has(key)) continue;
    checked.add(key);
    if (!goLineBreaksKeepOperand(node)) return false;
  }
  return true;
}

// The Go grammar only accepts types in new(...), while Go 1.26 also accepts
// expressions. Parse those calls as ordinary calls, preserving every offset.
function goExpressionAllocations(parser, text) {
  if (!text.includes("new")) return null;
  const lexer =
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|`[^`]*`?|[\p{L}_][\p{L}\p{N}_]*|0[xX][0-9a-fA-F_]*(?:\.[0-9a-fA-F_]*)?(?:[pP][+-]?[0-9_]+)?i?|(?:[0-9][0-9_]*(?:\.[0-9_]*)?|\.[0-9][0-9_]*)(?:[eE][+-]?[0-9_]+)?i?|[().,]|[\s\S]/gu;
  const stack = [];
  let previous, beforePrevious;
  let changed = false;
  let buffer;
  let work = 0;
  const limit = Math.max(1024 * 1024, text.length * 8);
  const valid = (call) => {
    const t = parser.parse("package demo\nfunc check() { _ = " + call + " }\n");
    try {
      return Boolean(t && !t.rootNode.hasError);
    } finally {
      t?.delete();
    }
  };
  for (const match of text.matchAll(lexer)) {
    const value = match[0],
      start = match.index;
    if (/^(?:\s|\/\/|\/\*)/.test(value)) continue;
    const token = { value, start, end: start + value.length };
    if (value === "(") {
      const isNew =
        previous?.value === "new" &&
        beforePrevious?.value !== "." &&
        !text.slice(previous.end, start).includes("\n");
      stack.push(isNew ? previous : null);
    } else if (value === ")" && stack.length) {
      const callee = stack.pop();
      if (callee) {
        const end = start + 1;
        work += end - callee.start;
        if (work > limit) return null;
        const call = buffer
          ? buffer.toString("utf16le", callee.start * 2, end * 2)
          : text.slice(callee.start, end);
        if (!valid(call)) {
          const expressionCall = "old" + call.slice(3);
          // Require a single operand, as Go's new does.
          const t = parser.parse(
            "package demo\nfunc check() { _ = " + expressionCall + " }\n",
          );
          let single = false;
          try {
            const outer = t?.rootNode.descendantsOfType("call_expression")[0];
            const list = field(outer, "arguments");
            const entries = list ? kids(list) : [];
            single =
              Boolean(t) &&
              !t.rootNode.hasError &&
              entries.length === 1 &&
              entries[0].type !== "variadic_argument" &&
              !list.children.some((c) => c.type === "...") &&
              goLineBreaksKeepOperand(outer);
          } finally {
            t?.delete();
          }
          if (single) {
            buffer ??= Buffer.from(text, "utf16le");
            buffer.write("old", callee.start * 2, "utf16le");
            changed = true;
          }
        }
      }
    }
    beforePrevious = previous;
    previous = token;
  }
  return changed ? buffer.toString("utf16le") : null;
}

export async function parseText(
  language,
  text,
  inspect,
  path = "expression",
  bytes,
) {
  const parser = await makeParser(language);
  let tree;
  try {
    tree = parser.parse(text);
    if (language === "go" && tree.rootNode.hasError) {
      const compatible = goExpressionAllocations(parser, text);
      if (compatible !== null) {
        let parsing = true;
        const fallback = parser.parse((index) =>
          (parsing ? compatible : text).slice(index),
        );
        parsing = false;
        if (
          fallback &&
          !fallback.rootNode.hasError &&
          goAllocationStatementsKeepLineBreaks(fallback.rootNode)
        ) {
          tree.delete();
          tree = fallback;
        } else {
          fallback?.delete();
        }
      }
    }
    const root = tree.rootNode;
    if (root.hasError) {
      const issue = root.descendantsOfType("ERROR")[0];
      throw new Error(
        "syntax error in " +
          basename(path) +
          (issue ? " at line " + line(issue) : ""),
      );
    }
    return await inspect({ root, language, bytes, text });
  } finally {
    tree?.delete();
    parser.delete();
  }
}

function stringLiteralType(node) {
  if (node.type === "union_type") return kids(node).every(stringLiteralType);
  return node.type === "literal_type" && kids(node)[0]?.type === "string";
}

function resultAnnotation(node) {
  if (node?.type === "type_annotation" && kids(node).some(stringLiteralType))
    return "string";
  return node?.text.replace(/^:\s*/, "").trim();
}

function argumentsOf(node) {
  const single = field(node, "parameter");
  if (single) return [{ name: single.text }];
  const list = field(node, "parameters");
  if (!list) return [];
  return kids(list).flatMap((p) => {
    const type = field(p, "type")?.text.replace(/^:\s*/, "").trim();
    switch (p.type) {
      case "identifier":
        return [{ name: p.text }];
      case "parameter": {
        const name = field(p, "pattern");
        if (
          name?.type === "identifier" &&
          !kids(p).some((n) => n.type === "mutable_specifier")
        )
          return [{ name: name.text, type }];
        break;
      }
      case "required_parameter": {
        const id = field(p, "pattern");
        if (id?.type === "identifier" && !field(p, "value"))
          return [{ name: id.text, type }];
        break;
      }
      case "typed_parameter": {
        const id = kids(p)[0];
        if (id?.type === "identifier") return [{ name: id.text, type }];
        break;
      }
      case "positional_separator":
        return [];
      case "parameter_declaration": {
        const names = p.childrenForFieldName("name");
        if (names.length) return names.map((n) => ({ name: n.text, type }));
        const decl = field(p, "declarator");
        if (decl?.type === "identifier" && type) {
          return [{ name: decl.text, type }];
        }
        if (decl?.type === "pointer_declarator") {
          const inner = field(decl, "declarator");
          if (inner?.type === "identifier" && type) {
            return [
              {
                name: inner.text,
                type: p.text.slice(0, p.text.lastIndexOf(inner.text)).trim(),
              },
            ];
          }
        }
        break;
      }
    }
    return [{ unsupported: p.type }];
  });
}

function* declarations(root, language, local) {
  for (let node of kids(root)) {
    if (js(language)) {
      if (node.type === "export_statement") {
        if (node.children.some((n) => n.type === "default")) continue;
        node = field(node, "declaration");
      } else if (!local) continue;
      if (!node) continue;
      if (["lexical_declaration", "variable_declaration"].includes(node.type)) {
        for (const binding of kids(node)) {
          const value = field(binding, "value");
          if (value?.type === "arrow_function")
            yield [field(binding, "name"), value];
        }
      } else if (
        ["function_declaration", "generator_function_declaration"].includes(
          node.type,
        )
      )
        yield [field(node, "name"), node];
    } else if (language === "rust") {
      if (
        node.type !== "function_item" ||
        (!local &&
          kids(node).find((n) => n.type === "visibility_modifier")?.text !==
            "pub")
      )
        continue;
      const restriction = field(node, "type_parameters")
        ? "generic function"
        : kids(node).some((n) => n.type === "function_modifiers")
          ? "modified function"
          : node.previousNamedSibling?.type === "attribute_item"
            ? "attributed function"
            : undefined;
      yield [field(node, "name"), node, restriction];
    } else if (node.type === "decorated_definition") {
      const inner = field(node, "definition");
      if (inner?.type === "function_definition")
        yield [field(inner, "name"), inner, "decorated"];
    } else if (language === "c" && node.type === "function_definition") {
      let decl = field(node, "declarator");
      while (decl?.type === "pointer_declarator")
        decl = field(decl, "declarator");
      if (decl?.type === "function_declarator") {
        const nameNode = field(decl, "declarator");
        if (nameNode?.type === "identifier")
          yield [
            nameNode,
            node,
            nameNode.text === "main" ? "entry point" : undefined,
          ];
      }
    } else if (
      ["function_declaration", "method", "function_definition"].includes(
        node.type,
      )
    )
      yield [field(node, "name"), node];
  }
}

function externalRustInput(root) {
  const available = new Set(["std", "core", "self"]);
  for (const item of kids(root))
    if (item.type === "mod_item" && field(item, "body"))
      available.add(field(item, "name").text);
  function externalImport(arg) {
    if (arg.type === "use_list") return kids(arg).some(externalImport);
    const prefix = arg.text.match(/^(?:::)?([a-zA-Z_]\w*)/)?.[1];
    return !available.has(prefix);
  }
  return root
    .descendantsOfType([
      "mod_item",
      "macro_invocation",
      "extern_crate_declaration",
      "use_declaration",
    ])
    .some((node) => {
      if (node.type === "use_declaration")
        return externalImport(field(node, "argument"));
      if (node.type === "mod_item") return !field(node, "body");
      if (node.type === "extern_crate_declaration") return true;
      const macro = field(node, "macro")?.text.split("::").at(-1);
      return [
        "include",
        "include_bytes",
        "include_str",
        "env",
        "option_env",
      ].includes(macro);
    });
}

function collect({ root, language }, local) {
  const external = language === "rust" && externalRustInput(root);
  return Array.from(
    declarations(root, language, local),
    ([id, node, special]) => {
      const cDecl =
        language === "c"
          ? (() => {
              let d = field(node, "declarator");
              let ptr = false;
              while (d?.type === "pointer_declarator") {
                ptr = true;
                d = field(d, "declarator");
              }
              return { fn: d, ptr };
            })()
          : null;
      const body = field(node, "body");
      let params = argumentsOf(cDecl?.fn ?? node);
      if (language === "bash" && body) {
        let maxArg = 0;
        for (const m of body.text.matchAll(
          /\$(?:\{([1-9][0-9]*)|([1-9][0-9]*))/g,
        )) {
          maxArg = Math.max(maxArg, Number(m[1] ?? m[2]));
        }
        params = Array.from({ length: maxArg }, (_, i) => ({
          name: "$" + (i + 1),
        }));
      }
      const risks = [];
      if (special) risks.push(special);
      if (external) risks.push("Rust requires standalone source");
      if (node.children.some((n) => n.type === "async")) risks.push("async");
      if (
        node.type === "generator_function_declaration" ||
        body?.descendantsOfType(["yield", "yield_expression"]).length
      )
        risks.push("generator");
      if (
        !params.length ||
        params.some((p) => p.unsupported) ||
        new Set(params.map((p) => p.name)).size !== params.length
      )
        risks.push("unsupported parameters");
      if (!body) risks.push("missing implementation");
      if (
        body?.descendantsOfType([
          "global_statement",
          "nonlocal_statement",
          "await_expression",
          "await",
        ]).length
      )
        risks.push("external state");
      if (
        body?.descendantsOfType([
          "for_statement",
          "while_statement",
          "for",
          "while",
          "for_in_statement",
        ]).length
      )
        risks.push("loop");
      if (
        body?.descendantsOfType([
          "raise_statement",
          "throw_statement",
          "try_statement",
        ]).length
      )
        risks.push("exceptions");
      return {
        name: id.text,
        language,
        node,
        params,
        body,
        line: line(node),
        risks,
        result:
          language === "c"
            ? cDecl?.ptr
              ? "const char *"
              : field(node, "type")?.text?.trim()
            : resultAnnotation(
                field(node, "return_type") ?? field(node, "result"),
              ),
      };
    },
  );
}

// Entries hold live Tree-sitter nodes and must never outlive the parse callback.
const exportsIndex = new WeakMap(),
  localIndex = new WeakMap();
function index(parsed, local = false) {
  const indexes = local ? localIndex : exportsIndex;
  if (!indexes.has(parsed)) {
    const all = collect(parsed, local),
      names = new Map();
    for (const entry of all) {
      if (!names.has(entry.name)) names.set(entry.name, []);
      names.get(entry.name).push(entry);
    }
    indexes.set(parsed, { all, names });
  }
  return indexes.get(parsed);
}
export const functions = (parsed) => index(parsed).all;

// Class methods sit outside the top-level contract, but they are part of a
// file's surface: plan lists them instead of omitting them silently.
// Python only for now; other languages' methods are not yet enumerated.
export function classMethods({ root, language }) {
  if (language !== "python") return [];
  const out = [];
  // Module-level classes may also sit inside control flow such as if or try.
  const classes = [];
  const findClasses = (node) => {
    for (const child of kids(node)) {
      const def =
        child.type === "decorated_definition"
          ? field(child, "definition")
          : child;
      if (def?.type === "class_definition") classes.push(def);
      else if (def?.type !== "function_definition") findClasses(child);
    }
  };
  findClasses(root);
  for (const cls of classes) {
    const body = field(cls, "body");
    if (!body) continue;
    // Methods may sit inside class-body control flow such as if or try.
    // Nested classes and function bodies are separate scopes.
    const visit = (node) => {
      for (const member of kids(node)) {
        const fn =
          member.type === "function_definition"
            ? member
            : member.type === "decorated_definition"
              ? field(member, "definition")
              : null;
        if (fn?.type === "function_definition") {
          out.push({
            name: field(cls, "name").text + "." + field(fn, "name").text,
            language,
            line: line(fn),
          });
        } else if (!fn && member.type !== "class_definition") visit(member);
      }
    };
    visit(body);
  }
  return out;
}

export function select(parsed, name, local = false) {
  const matches = index(parsed, local).names.get(name) ?? [];
  if (local && !matches.length) return null;
  ensure(
    matches.length === 1,
    "expected one top-level function or named export: " + name,
  );
  const fn = matches[0];
  const blocked = fn.risks.filter((r) => r !== "loop" && r !== "exceptions");
  ensure(
    blocked.length === 0,
    "outside the scalar contract: " + blocked.join(", "),
  );
  return fn;
}
