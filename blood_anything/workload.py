"""Observe a trusted Python workload in a fresh interpreter."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from . import sources, unit


def run(script, source="", name=""):
    script = script.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="blood-workload-") as tmp:
        data = Path(tmp) / "results.json"
        child = subprocess.run(
            [
                sys.executable,
                "-I",
                "-B",
                str(Path(__file__).with_name("drivers") / "workload.py"),
                str(script),
                str(data),
                str(source),
                name,
            ],
            check=False,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=120,
        )
        if child.returncode or not data.is_file():
            raise ValueError(
                "workload failed: " + child.stderr[-1200:].decode(errors="replace")
            )
        return json.loads(data.read_bytes())


def capture(script, source, name):
    if source.suffix != ".py":
        raise ValueError("--from-tests requires a Python source")
    before = unit.digest(script.read_bytes())
    rows, values = run(script, source, name)
    if before != unit.digest(script.read_bytes()):
        raise ValueError("workload changed during recording")
    unit.result_type(values, len(rows))
    return rows, values, before


def profile(root, script):
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("profile needs a project directory")
    candidates = {
        (c["path"], c["line"], c["name"])
        for c in sources.analyze(root)
        if c["path"].endswith(".py")
    }
    elapsed, stats = run(script)
    results = []
    for file, line, name, calls, duration in stats:
        if file.startswith("<"):
            continue
        path = Path(file).resolve()
        if not path.is_relative_to(root):
            continue
        rel = path.relative_to(root).as_posix()
        if (rel, line, name) not in candidates:
            continue
        fraction = min(1.0, duration / elapsed)
        results.append(
            {
                "path": rel,
                "line": line,
                "name": name,
                "calls": calls,
                "inclusive_seconds": duration,
                "share": fraction,
                "speedup_ceiling": 1 / (1 - fraction) if fraction < 1 else None,
            }
        )
    results.sort(key=lambda entry: -entry["share"])
    return {
        "status": "OK",
        "workload_seconds": elapsed,
        "functions": results,
        "note": "Inclusive times overlap. Ceilings assume zero cost for the entire function, including callees.",
    }
