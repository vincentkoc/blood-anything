"""A fresh, typed, native Blood runner. Never link the source implementation."""

import json
import re
import subprocess
from pathlib import Path

PACKAGE = """Package {
    name: "replay"
    version: "0.1.0"
    entry: "replay.main"
}
"""


def signature(types, result):
    args = ", ".join(f"a{i}: {t}" for i, t in enumerate(types))
    return f"pub fn port({args}) -> {result}"


def harness(code, types, result, *, entry="port"):
    fields = "\n".join(f"    a{i}: {t}" for i, t in enumerate(types))
    args = ", ".join(f"row.a{i}" for i in range(len(types)))
    return f"""namespace replay

{code}

@derive(std.Json)
priv struct Row {{
{fields}
}}

pub fn main() needs {{ std.sys.Stdio }} fails {{ std.sys.IoError, std.Malformed, std.json.Bad }} {{
    let buf = std.bytes.Bytes.new()
    while std.sys.Stdio.read_in(mut buf)? > 0 {{}}
    let text = buf.to_str()?
    let rows: Vec<Row> = std.json.decode(text)?
    for row in rows {{
        let result: {result} = {entry}({args})
        std.sys.Stdio.write_out(std.json.encode(result))?
        std.sys.Stdio.write_out("\\n")?
    }}
}}
"""


def run(cmd, cwd, timeout, payload=b""):
    p = subprocess.run(
        cmd,
        check=False,
        cwd=cwd,
        input=payload,
        capture_output=True,
        timeout=timeout,
    )
    if p.returncode:
        detail = (p.stdout + p.stderr).decode(errors="replace")[-3000:]
        raise ValueError(f"{cmd[0]} exited {p.returncode}: {detail}")
    return p.stdout.decode()


def screen(code):
    """Flag obvious capability requests before building a purportedly pure port."""
    text = re.sub(r'//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\])*"', " ", code, flags=re.DOTALL)
    if re.search(
        r"\b(needs|provide|extern|namespace)\b|\bstd\s*\.\s*(sys|os|ffi|Unsafe)\b|@(export|c_fn)\b",
        text,
    ):
        raise ValueError("a pure port cannot request effects, FFI or another namespace")


def compile_port(directory: Path, code, types, result):
    screen(code)
    (directory / "package.blood").write_text(PACKAGE, encoding="utf-8")
    (directory / "main.blood").write_text(
        harness(code, types, result), encoding="utf-8"
    )
    version = run(["blood", "--version"], directory, 10).strip()
    run(["blood", "check"], directory, 120)
    run(["blood", "lint"], directory, 120)
    run(["blood", "build", "-o", "runner"], directory, 120)
    return version


def replay(directory, rows, result):
    data = [{f"a{i}": x for i, x in enumerate(row)} for row in rows]
    payload = json.dumps(data, ensure_ascii=False).encode()
    output = run([str(directory.resolve() / "runner")], directory, 15, payload)
    lines = output.removesuffix("\n").split("\n")
    if len(lines) != len(rows):
        raise ValueError(f"expected {len(rows)} output lines, got {len(lines)}")
    values = [json.loads(line) for line in lines]
    kind = {"str": str, "bool": bool, "i64": int}[result]
    if any(type(v) is not kind for v in values):
        raise ValueError(f"invalid output for {result}")
    return values
