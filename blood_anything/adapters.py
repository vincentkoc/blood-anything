"""Standard-library drivers for Ruby functions and single-file Go units."""

import json
import re
import subprocess
import tempfile
from pathlib import Path

DRIVERS = Path(__file__).with_name("drivers")


# Compile a private package with the original's imports and declarations intact.
# Reflection checks the actual compiled signature, independently of discovery.


GO_FN = re.compile(
    r"(?m)^[ \t]*func\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*([A-Za-z_]\w*)\s*\{"
)
RUBY_FN = re.compile(
    r"(?m)^def[ \t]+([A-Za-z_]\w*[?!]?)[ \t]*(?:\(([^)\n]*)\)|([^;\n]*))"
)


def go_types(match):
    fields = [part.strip().split() for part in match[2].split(",") if part.strip()]
    params, types = [], []
    for field in fields:
        if len(field) not in (1, 2):
            raise ValueError("unsupported Go signature")
        params.append(field[0])
        if len(field) == 2:
            types.extend([field[1]] * (len(params) - len(types)))
    if len(params) != len(types):
        raise ValueError("expected named Go arguments")
    return params, types, match[3]


def analyze(code, suffix):
    if suffix == ".go":
        code = re.sub(
            r"//[^\n]*|/\*.*?\*/",
            lambda m: "\n" * m[0].count("\n"),
            code,
            flags=re.DOTALL,
        )
        for match in GO_FN.finditer(code):
            try:
                params, types, result = go_types(match)
            except ValueError:
                continue
            risks = set()
            if set(types + [result]) - {"int", "int32", "int64", "string", "bool"}:
                risks.add("complex signature")
            yield match[1], params, risks, code.count("\n", 0, match.start()) + 1
    else:
        for match in RUBY_FN.finditer(code):
            params = [
                v.strip() for v in (match[2] or match[3] or "").split(",") if v.strip()
            ]
            risks = set()
            if not all(p.isidentifier() for p in params):
                risks.add("complex signature")
            yield match[1], params, risks, code.count("\n", 0, match.start()) + 1


def build_go(source, name, root):
    code = source.read_text(encoding="utf-8")
    if (
        not re.fullmatch(r"[a-zA-Z_]\w*", name)
        or name in ("main", "init")
        or not any(m[1] == name for m in GO_FN.finditer(code))
    ):
        raise ValueError("expected a named top-level Go function")
    code, count = re.subn(r"(?m)^([ \t]*package[ \t]+)\w+", r"\g<1>main", code, count=1)
    if count != 1:
        raise ValueError("Go file needs a package declaration")
    (root / "source.go").write_text(code, encoding="utf-8")
    (root / "driver.go").write_text(
        (DRIVERS / "observe.go.txt").read_text().replace("FUNCTION", name),
        encoding="utf-8",
    )
    proc = subprocess.run(
        ["go", "build", "-o", "observe", "driver.go", "source.go"],
        cwd=root,
        check=False,
        capture_output=True,
        timeout=120,
        stdin=subprocess.DEVNULL,
    )
    if proc.returncode:
        raise ValueError(
            "Go build failed: " + proc.stderr[-1000:].decode(errors="replace")
        )
    return [str(root / "observe")]


def observe(source, name, rows, timeout, token):
    with tempfile.TemporaryDirectory(prefix="blood-source-") as tmp:
        if source.suffix == ".go":
            command, payload = (
                build_go(source, name, Path(tmp)),
                {"token": token, "rows": rows},
            )
        else:
            command, payload = (
                ["ruby", "-EUTF-8", str(DRIVERS / "observe.rb")],
                [str(source), name, rows, token],
            )
        child = subprocess.run(
            command,
            cwd=source.parent,
            check=False,
            capture_output=True,
            timeout=timeout,
            input=json.dumps(payload, ensure_ascii=False).encode(),
        )
    if child.returncode:
        raise ValueError(
            "observation failed: " + child.stderr[-1000:].decode(errors="replace")
        )
    if child.stderr:
        raise ValueError("source must not write to stderr")
    return child.stdout
