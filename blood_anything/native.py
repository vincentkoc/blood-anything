"""A fresh, typed, native Blood runner. Never link the source implementation."""

import json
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


def harness(code, types, result):
    fields = "\n".join(f"    a{i}: {t}" for i, t in enumerate(types))
    args = ", ".join(f"row.a{i}" for i in range(len(types)))
    return f"""namespace replay

{code}

@derive(std.Json)
priv struct Row {{
{fields}
}}

pub fn main() needs {{ std.sys.Stdio, std.sys.Fs }} fails {{ std.sys.IoError, std.Malformed, std.json.Bad }} {{
    let text = std.sys.Fs.read_text("inputs.json")?
    let rows: Vec<Row> = std.json.decode(text)?
    for row in rows {{
        let result: {result} = port({args})
        std.sys.Stdio.write_out(std.json.encode(result))?
        std.sys.Stdio.write_out("\\n")?
    }}
}}
"""


def run(cmd, cwd, timeout):
    p = subprocess.run(
        cmd,
        check=False,
        cwd=cwd,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        timeout=timeout,
    )
    if p.returncode:
        detail = (p.stdout + p.stderr).decode(errors="replace")[-3000:]
        raise ValueError(f"{cmd[0]} exited {p.returncode}: {detail}")
    return p.stdout.decode()


def compile_port(directory: Path, code, types, result):
    (directory / "package.blood").write_text(PACKAGE, encoding="utf-8")
    (directory / "main.blood").write_text(
        harness(code, types, result), encoding="utf-8"
    )
    version = run(["blood", "--version"], directory, 10).strip()
    run(["blood", "build", "-o", "runner"], directory, 120)
    return version


def replay(directory, rows, result):
    data = [{f"a{i}": x for i, x in enumerate(row)} for row in rows]
    (directory / "inputs.json").write_text(
        json.dumps(data, ensure_ascii=False), encoding="utf-8"
    )
    output = run([str(directory / "runner")], directory, 15)
    lines = output.removesuffix("\n").split("\n")
    if len(lines) != len(rows):
        raise ValueError(f"expected {len(rows)} output lines, got {len(lines)}")
    values = [json.loads(line) for line in lines]
    kind = {"str": str, "bool": bool, "i64": int}[result]
    if any(type(v) is not kind for v in values):
        raise ValueError(f"invalid output for {result}")
    return values
