"""Observe a trusted Python workload in a fresh interpreter."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from . import sources, unit

_DRIVER = r"""
import cProfile, json, os, runpy, sys, time
from pathlib import Path
script, data, source, name = sys.argv[1:]
sys.path[:0] = [str(Path(script).parent), os.getcwd()]
sys.argv = [script]
rows, results, active = [], [], {}
def trace(frame, event, value):
    if event not in ("call", "return"):
        return
    code = frame.f_code
    if code.co_qualname != name or os.path.realpath(code.co_filename) != source:
        return
    if event == "call":
        if len(rows) >= 10000:
            raise ValueError("over 10000 calls; use a smaller workload")
        active[frame] = len(rows)
        rows.append([frame.f_locals[p] for p in code.co_varnames[:code.co_argcount]])
        results.append(None)
    else:
        results[active.pop(frame)] = value

profile = cProfile.Profile()
t0 = time.perf_counter()
if source:
    sys.setprofile(trace)
else:
    profile.enable()
try:
    runpy.run_path(script, run_name="__main__")
except SystemExit as exit:
    if exit.code not in (None,0):
        raise
finally:
    if source:
        sys.setprofile(None)
    else:
        profile.disable()
elapsed = time.perf_counter() - t0
if source:
    if not rows or active:
        raise ValueError("no complete calls to the requested function")
    if any(type(x) not in (int, bool, str) for x in results):
        raise ValueError("workload raised or returned a non-scalar")
    output = [rows, results]
else:
    output = [elapsed, [[entry.code.co_filename, entry.code.co_firstlineno,
                        entry.code.co_name, entry.callcount, entry.totaltime]
                       for entry in profile.getstats() if hasattr(entry.code, "co_filename")]]
Path(data).write_text(json.dumps(output, allow_nan=False))
"""


def run(script, source="", name=""):
    script = script.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="blood-workload-") as tmp:
        data = Path(tmp) / "results.json"
        child = subprocess.run(
            [
                sys.executable,
                "-I",
                "-B",
                "-c",
                _DRIVER,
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
