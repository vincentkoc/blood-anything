import cProfile
import json
import os
import runpy
import sys
import time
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
        row = [frame.f_locals[p] for p in code.co_varnames[: code.co_argcount]]
        if any(type(item) not in (int, bool, str) for item in row):
            raise ValueError("workload arguments must be exact portable scalar types")
        rows.append(row)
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
    if exit.code not in (None, 0):
        raise
finally:
    if source:
        intact = sys.getprofile() is trace
        sys.setprofile(None)
    else:
        profile.disable()
elapsed = time.perf_counter() - t0
if source:
    if not intact:
        raise ValueError("workload capture was interrupted")
    if not rows or active:
        raise ValueError("no complete calls to the requested function")
    if any(type(x) not in (int, bool, str) for x in results):
        raise ValueError("workload raised or returned a non-scalar")
    output = [rows, results]
else:
    output = [
        elapsed,
        [
            [
                entry.code.co_filename,
                entry.code.co_firstlineno,
                entry.code.co_name,
                entry.callcount,
                entry.totaltime,
            ]
            for entry in profile.getstats()
            if hasattr(entry.code, "co_filename")
        ],
    ]
Path(data).write_text(json.dumps(output, allow_nan=False))
