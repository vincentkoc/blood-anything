"""A fresh, typed, native Blood runner. Never link the source implementation."""

import json
import os
import platform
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
    template = (Path(__file__).with_name("drivers") / "runner.blood.in").read_text()
    parts = {
        "ARGS": args,
        "CODE": code,
        "FIELDS": fields,
        "ENTRY": entry,
        "RESULT": result,
        "WRITE": "std.sys.Stdio.write_out(std.json.encode(result))?",
    }
    return re.sub(
        r"@(ARGS|CODE|FIELDS|ENTRY|RESULT|WRITE)@", lambda m: parts[m[1]], template
    )


def compiler_env(env):
    if (
        platform.system() == "Linux"
        and platform.machine().lower() in ("x86_64", "amd64")
        and not env.get("BLOOD_CPU")
    ):
        return {**env, "BLOOD_CPU": "generic"}
    return env


def run(cmd, cwd, timeout, payload=b"", *, env=None):
    if cmd[0] == "blood":
        env = compiler_env(os.environ if env is None else env)
    p = subprocess.run(
        cmd,
        check=False,
        cwd=cwd,
        input=payload,
        env=env,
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


def _native_observation(choice):
    if not isinstance(choice, dict):
        return False
    observed = choice.get("observation")
    return (
        choice.get("engine") == "native"
        and choice.get("cached") is False
        and choice.get("refusal") == ""
        and isinstance(observed, dict)
        and observed.get("engine") == "native"
        and observed.get("stop") == "Complete"
        and type(observed.get("ran")) is int
        and observed["ran"] > 0
    )


def test_port(directory):
    data = json.loads(
        run(
            ["blood", "test", "--json", "--engine", "native"],
            directory,
            120,
            env={**os.environ, "BLOOD_NO_VERDICT_CACHE": "1"},
        )
    )
    counts = (
        "exit_code",
        "picked",
        "executed",
        "passed",
        "cached",
        "skipped",
        "refused",
        "omitted",
        "failed",
    )
    if not (
        isinstance(data, dict)
        and data.get("ok") is True
        and all(type(data.get(key)) is int for key in counts)
        and data["exit_code"] == 0
        and data.get("requested_engine") == "native"
        and isinstance(data.get("choices"), list)
        and len(data["choices"]) == data["picked"]
        and all(_native_observation(choice) for choice in data["choices"])
        and data["picked"] > 0
        and data["picked"] == data["executed"] == data["passed"]
        and all(
            data[key] == 0
            for key in ("cached", "skipped", "refused", "omitted", "failed")
        )
    ):
        raise ValueError("expected every native test to run and pass")
    return data["passed"]
