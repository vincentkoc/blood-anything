import { functions, js, kids, field, line } from "./syntax.mjs";

// Keep exported declarations outside the scalar reader visible in the inventory.
// A name here never grants permission to execute the file.
export function otherExports(parsed) {
  const { root, language } = parsed;
  const handled = new Set(functions(parsed).map((fn) => fn.node.startIndex));
  const rows = [];
  const add = (node, reason, name) =>
    rows.push({ line: line(node), name: name ?? null, reason });
  for (const node of kids(root)) {
    if (js(language)) {
      if (
        node.type !== "export_statement" ||
        node.children.some((n) => n.type === "type")
      )
        continue;
      const decl = field(node, "declaration");
      if (node.children.some((n) => n.type === "default")) {
        add(node, "default export", "default");
      } else if (!decl) {
        const specs = node.descendantsOfType("export_specifier");
        if (!specs.length) add(node, "wildcard or unresolved re-export");
        for (const item of specs) {
          if (item.children.some((n) => n.type === "type")) continue;
          add(
            item,
            field(node, "source") ? "named re-export" : "indirect export",
            (field(item, "alias") ?? field(item, "name"))?.text,
          );
        }
      } else if (
        ["lexical_declaration", "variable_declaration"].includes(decl.type)
      ) {
        for (const binding of kids(decl)) {
          if (handled.has(field(binding, "value")?.startIndex)) continue;
          const name = field(binding, "name");
          add(
            binding,
            "exported value",
            name?.type === "identifier" ? name.text : null,
          );
        }
      } else if (
        !handled.has(decl.startIndex) &&
        !["interface_declaration", "type_alias_declaration"].includes(decl.type)
      ) {
        add(decl, "unsupported export", field(decl, "name")?.text);
      }
    } else if (language === "python") {
      const d =
        node.type === "decorated_definition" ? field(node, "definition") : node;
      if (d?.type === "class_definition")
        add(d, "class", field(d, "name")?.text);
      if (
        node.type === "expression_statement" &&
        field(kids(node)[0], "left")?.text === "__all__"
      )
        add(node, "explicit public namespace requires review", "__all__");
    } else if (language === "rust") {
      const publicItem = (item) =>
        kids(item).some(
          (n) => n.type === "visibility_modifier" && n.text === "pub",
        );
      if (node.type === "impl_item") {
        const body = field(node, "body");
        if (body)
          for (const item of kids(body))
            if (publicItem(item))
              add(item, "associated Rust item", field(item, "name")?.text);
      } else if (publicItem(node) && !handled.has(node.startIndex)) {
        add(
          node,
          "Rust " + node.type.replaceAll("_", " "),
          field(node, "name")?.text,
        );
      }
    } else if (language === "go") {
      if (node.type === "method_declaration")
        add(node, "method with receiver", field(node, "name")?.text);
      for (const spec of node.descendantsOfType([
        "type_spec",
        "var_spec",
        "const_spec",
      ])) {
        for (const name of spec.childrenForFieldName("name"))
          if (/^\p{Lu}/u.test(name.text))
            add(spec, "exported value or type", name.text);
      }
    } else if (
      language === "ruby" &&
      ["class", "module", "singleton_method"].includes(node.type)
    ) {
      add(node, node.type.replaceAll("_", " "), field(node, "name")?.text);
    }
  }
  return rows;
}
