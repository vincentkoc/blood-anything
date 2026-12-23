"""Translate supported Tree-sitter nodes to the shared scalar expression tree.

Only syntax is read here. In particular no language runtime or project dependency
is loaded. Decline incomplete nodes rather than recovering a plausible subtree.
"""

import ast
import importlib
import re

from .draft import Function, Unsupported

_GRAMMARS = {
    ".js": ("javascript", "language", "js"),
    ".mjs": ("javascript", "language", "js"),
    ".ts": ("typescript", "language_typescript", "js"),
    ".mts": ("typescript", "language_typescript", "js"),
    ".go": ("go", "language", "go"),
    ".rb": ("ruby", "language", "ruby"),
}
_COMPARISON = {
    "==": ast.Eq,
    "===": ast.Eq,
    "!=": ast.NotEq,
    "!==": ast.NotEq,
    "<": ast.Lt,
    "<=": ast.LtE,
    ">": ast.Gt,
    ">=": ast.GtE,
}
_ARITH = {"+": ast.Add, "-": ast.Sub, "*": ast.Mult, "/": ast.Div, "%": ast.Mod}
_METHODS = {
    "js": {"startsWith": "startswith", "endsWith": "endswith", "includes": "contains"},
    "ruby": {
        "start_with?": "startswith",
        "end_with?": "endswith",
        "include?": "contains",
    },
    "go": {
        "HasPrefix": "startswith",
        "HasSuffix": "endswith",
        "Contains": "contains",
        "ReplaceAll": "replace",
    },
}


class MissingParser(Unsupported):
    pass


def parse_foreign(source, name):
    if source.suffix not in _GRAMMARS:
        raise Unsupported(f"cannot draft {source.suffix} sources")
    grammar, attribute, language = _GRAMMARS[source.suffix]
    try:
        from tree_sitter import Language, Parser

        module = importlib.import_module(f"tree_sitter_{grammar}")
    except ImportError as exc:
        raise MissingParser(
            f"automatic {grammar} conversion needs the optional blood-anything[convert] parsers; "
            "install the extra or supply --port"
        ) from exc
    parser = Parser(Language(getattr(module, attribute)()))
    raw = source.read_bytes()
    raw.decode("utf-8")
    root = parser.parse(raw).root_node
    if root.has_error:
        raise Unsupported(
            f"cannot draft: {grammar} parser found an error in {source.name}"
        )
    return Reader(language).function(root, name)


def _text(node):
    return node.text.decode("utf-8")


def _error(node, why=None):
    raise Unsupported(
        f"cannot draft at line {node.start_point.row + 1}: {why or node.type}"
    )


def _field(node, key):
    value = node.child_by_field_name(key)
    if value is None:
        _error(node, f"missing {key} in {node.type}")
    return value


def _children(node):
    return [
        v
        for v in node.named_children
        if v.type not in ("comment", "line_comment", "block_comment")
    ]


def _single(node):
    children = _children(node)
    if len(children) != 1:
        _error(node, "expected a single value")
    return children[0]


def _identifier(node):
    if node.type != "identifier":
        _error(node, "expected a plain identifier")
    return _text(node)


def _string(node, language):
    text = _text(node)
    if any(c.type == "interpolation" for c in _children(node)):
        _error(node, "string interpolation")
    if text[0] not in ("'", '"') or text[-1] != text[0]:
        _error(node, "unsupported string syntax")
    if language == "ruby" and text[0] == "'" and "\\" in text:
        _error(node, "escaped single-quoted Ruby string")
    if "\\" in re.sub(r"""\\[nrt'"/\\]""", "", text):
        _error(node, "unsupported string escape")
    try:
        return ast.literal_eval(text.replace(r"\/", "/"))
    except (ValueError, SyntaxError):
        _error(node, "unsupported string literal")


def _loc(node, expression):
    expression.lineno = node.start_point.row + 1
    return expression


def _name(name):
    return ast.Name(id=name, ctx=ast.Load())


def _call(name, args):
    return ast.Call(func=_name(name), args=args, keywords=[])


class Reader:
    def __init__(self, language):
        self.language = language

    def declarations(self, root):
        for item in _children(root):
            if self.language == "js":
                if item.type != "export_statement" or any(
                    c.type == "default" for c in item.children
                ):
                    continue
                decl = item.child_by_field_name("declaration")
                if not decl:
                    continue
                if decl.type == "function_declaration":
                    yield _text(_field(decl, "name")), decl
                if decl.type in ("lexical_declaration", "variable_declaration"):
                    for part in _children(decl):
                        arrow = part.child_by_field_name("value")
                        if arrow and arrow.type == "arrow_function":
                            yield _text(_field(part, "name")), arrow
            elif item.type in ("function_declaration", "method"):
                yield _text(_field(item, "name")), item

    def function(self, root, name):
        matches = [fn for symbol, fn in self.declarations(root) if symbol == name]
        if len(matches) != 1:
            raise Unsupported(
                "cannot draft: expected one top-level named function or export"
            )
        fn = matches[0]
        if any(c.type in ("async", "*") for c in fn.children):
            _error(fn, "async or generator function")
        single = fn.child_by_field_name("parameter")
        params = [_identifier(single)] if single else []
        if not single:
            for param in _children(_field(fn, "parameters")):
                if param.type == "parameter_declaration":
                    params.extend(
                        _identifier(v) for v in param.children_by_field_name("name")
                    )
                elif (
                    param.type == "required_parameter"
                    and not param.child_by_field_name("value")
                ):
                    params.append(_identifier(_field(param, "pattern")))
                else:
                    params.append(_identifier(param))
        body = _field(fn, "body")
        if fn.type == "arrow_function" and body.type != "statement_block":
            stmts = [self.returned(body)]
        else:
            stmts = self.statements(body, tail=True)
        return Function(name, params, stmts, self.language)

    def returned(self, node):
        return _loc(node, ast.Return(value=self.expr(node)))

    def statements(self, node, tail):
        if node.type in (
            "statement_block",
            "block",
            "statement_list",
            "body_statement",
            "then",
            "else",
            "else_clause",
        ):
            items = _children(node)
        else:
            items = [node]
        out = []
        for i, item in enumerate(items):
            last = tail and i == len(items) - 1
            kind = item.type
            if kind in ("block", "statement_list", "statement_block"):
                out.extend(self.statements(item, last))
            elif kind in ("return", "return_statement"):
                out.append(self.returned(_single(item)))
            elif kind in ("if", "if_statement", "if_modifier", "elsif"):
                if item.child_by_field_name("initializer"):
                    _error(item, "if initializer")
                condition = self.expr(_field(item, "condition"))
                yes = _field(item, "body" if kind == "if_modifier" else "consequence")
                no = item.child_by_field_name("alternative")
                out.append(
                    _loc(
                        item,
                        ast.If(
                            test=condition,
                            body=self.statements(yes, last),
                            orelse=self.statements(no, last) if no else [],
                        ),
                    )
                )
            elif kind in ("lexical_declaration", "short_var_declaration", "assignment"):
                if kind == "lexical_declaration":
                    declaration = _single(item)
                    ident, value = (
                        _field(declaration, "name"),
                        _field(declaration, "value"),
                    )
                else:
                    ident, value = _field(item, "left"), _field(item, "right")
                    if kind == "short_var_declaration":
                        ident = _single(ident)
                target = ast.Name(id=_identifier(ident), ctx=ast.Store())
                out.append(
                    _loc(item, ast.Assign(targets=[target], value=self.expr(value)))
                )
            elif last and self.language == "ruby":
                out.append(self.returned(item))
            else:
                _error(item)
        return out

    def expr(self, node):
        return _loc(node, self.expression(node))

    def expression(self, node):
        kind = node.type
        if kind in (
            "argument_list",
            "expression_list",
            "parenthesized_expression",
            "parenthesized_statements",
        ):
            return self.expr(_single(node))
        if kind == "identifier":
            return _name(_identifier(node))
        if kind in ("true", "false"):
            return ast.Constant(value=kind == "true")
        if kind in ("integer", "number", "int_literal"):
            if not re.fullmatch(r"0|[1-9][0-9]*", _text(node)):
                _error(node, "expected a decimal integer")
            return ast.Constant(value=int(_text(node)))
        if kind in ("string", "interpreted_string_literal"):
            return ast.Constant(value=_string(node, self.language))
        if kind in ("unary", "unary_expression"):
            op = _text(_field(node, "operator"))
            if op in ("-", "!"):
                return ast.UnaryOp(
                    op=ast.Not() if op == "!" else ast.USub(),
                    operand=self.expr(_single(node)),
                )
        if kind in ("binary", "binary_expression"):
            op = _text(_field(node, "operator"))
            left, right = (
                self.expr(_field(node, "left")),
                self.expr(_field(node, "right")),
            )
            if op in _COMPARISON and (
                op not in ("===", "!==") or self.language == "js"
            ):
                return ast.Compare(
                    left=left, ops=[_COMPARISON[op]()], comparators=[right]
                )
            if op in ("&&", "||"):
                return ast.BoolOp(
                    op=ast.And() if op == "&&" else ast.Or(), values=[left, right]
                )
            if op in _ARITH:
                operator = (
                    ast.FloorDiv()
                    if self.language == "ruby" and op == "/"
                    else _ARITH[op]()
                )
                return ast.BinOp(left=left, op=operator, right=right)
            _error(node, f"unsupported operator {op}")
        if kind in ("ternary_expression", "conditional"):
            return ast.IfExp(
                test=self.expr(_field(node, "condition")),
                body=self.expr(_field(node, "consequence")),
                orelse=self.expr(_field(node, "alternative")),
            )
        if kind in ("call", "call_expression", "member_expression"):
            return self.call(node)
        _error(node)

    def call(self, node):
        arguments = node.child_by_field_name("arguments")
        args = [self.expr(arg) for arg in _children(arguments)] if arguments else []
        if self.language == "ruby":
            if node.child_by_field_name("block") or any(
                c.type == "&." for c in node.children
            ):
                _error(node)
            receiver = _field(node, "receiver")
            method = _text(_field(node, "method"))
        else:
            fn = node if node.type == "member_expression" else _field(node, "function")
            if (
                fn.type == "identifier"
                and self.language == "go"
                and _text(fn) in ("len", "min", "max")
            ):
                return _call(_text(fn), args)
            if fn.type == "selector_expression" and self.language == "go":
                if _text(_field(fn, "operand")) != "strings" or not args:
                    _error(node)
                method = _text(_field(fn, "field"))
                receiver = _children(arguments)[0]
                args = args[1:]
            elif fn.type == "member_expression" and self.language == "js":
                if fn.child_by_field_name("optional_chain") or node.child_by_field_name(
                    "optional_chain"
                ):
                    _error(node)
                receiver = _field(fn, "object")
                method = _text(_field(fn, "property"))
                if (
                    _text(receiver) == "Math"
                    and method in ("abs", "min", "max")
                    and arguments
                ):
                    return _call(method, args)
            else:
                _error(node)
        if (
            not args
            and method in ("length", "size")
            and self.language in ("ruby", "js")
        ) and (
            self.language == "ruby"
            or (method == "length" and node.type == "member_expression")
        ):
            return _call("len", [self.expr(receiver)])
        mapped = _METHODS[self.language].get(method)
        if not mapped:
            _error(node, f"unsupported method {method}")
        return ast.Call(
            func=ast.Attribute(value=self.expr(receiver), attr=mapped, ctx=ast.Load()),
            args=args,
            keywords=[],
        )
