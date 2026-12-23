"""Read-only coverage, approval and paired process-level measurements."""

import statistics
import time

from . import runtime, sources, unit


def coverage(root):
    target = unit.load(root)
    distinct = len(set(map(tuple, target.rows)))
    warnings = []
    if distinct < len(target.rows):
        warnings.append(f"{len(target.rows) - distinct} repeated calls")
    columns = []
    for i, kind in enumerate(target.types):
        values = {row[i] for row in target.rows}
        col = {"argument": i, "type": kind, "distinct": len(values)}
        if len(values) == 1:
            warnings.append(f"a{i} never varies")
        if kind == "i64":
            col.update(min=min(values), max=max(values), includes_zero=0 in values)
        elif kind == "str":
            col.update(
                empty="" in values,
                unicode=any(not s.isascii() for s in values),
                supplementary=any(any(ord(c) > 0xFFFF for c in s) for s in values),
            )
            if not col["empty"]:
                warnings.append(f"a{i} has no recorded empty string")
            if not col["unicode"]:
                warnings.append(
                    f"a{i} has only ASCII recordings; check length thresholds with multibyte text"
                )
            if not col["supplementary"] and target.source.suffix in {
                ".js",
                ".mjs",
                ".ts",
                ".mts",
            }:
                warnings.append(
                    f"a{i} has no recorded UTF-16 surrogate pair; check a supplementary character"
                )
        columns.append(col)
    if len(set(target.expected)) == 1:
        warnings.append("only one result observed")
    return {
        "status": "OK",
        "function": target.name,
        "recorded": len(target.rows),
        "distinct": distinct,
        "arguments": columns,
        "distinct_results": len(set(target.expected)),
        "warnings": warnings,
        "scope": "recorded inputs and outputs",
    }


def confidence(root):
    info = coverage(root)
    target, report = unit.approved(root)
    mode, gate_id = runtime.route(root)
    if gate_id and gate_id != report["gate_id"]:
        raise ValueError("route refers to an earlier gate; disable or enable again")
    if target.limits:
        info["warnings"].append(f"integer inputs restricted to {target.limits}")
    if not report.get("properties"):
        info["warnings"].append("no frozen properties")
    if not report.get("native_tests"):
        info["warnings"].append("no port_tests.blood")
    if all(t == "bool" for t in target.types) and report["distinct"] == 2 ** len(
        target.types
    ):
        domain = "all boolean combinations"
    elif report["distinct"] == report.get("domain_size"):
        domain = "all inputs in recorded range"
    else:
        domain = "sampled"
        if any(
            report["groups"][group] < report["requested_per_group"]
            for group in ("fresh", "near")
        ):
            info["warnings"].append("held-out group smaller than requested")
    return {
        "status": "PASS",
        "coverage": info,
        "mode": mode,
        "domain": domain,
        "gate": report,
    }


def bench(root, rounds, inputs=None):
    if not 1 <= rounds <= 50:
        raise ValueError("expected 1 to 50 rounds")
    target, report = unit.approved(root)
    rows = target.rows if inputs is None else inputs
    target.validate(rows)
    timings = {"original": [], "native": []}
    calls = {
        "original": lambda: sources.observe(target.source, target.name, rows),
        "native": lambda: runtime.replay(target, rows),
    }
    for i in range(rounds + 1):
        results = {}
        for name in list(calls)[:: (-1 if i % 2 else 1)]:
            start = time.perf_counter_ns()
            results[name] = calls[name]()
            elapsed = time.perf_counter_ns() - start
            if i:
                timings[name].append(elapsed)
        for name, answers in results.items():
            if unit.result_type(answers, len(rows)) != target.result:
                raise ValueError(f"{name} result type changed")
        if results["original"] != results["native"] or (
            inputs is None and results["original"] != target.expected
        ):
            raise ValueError("benchmark answers differ; discard timings")
    if unit.approved(root)[1]["gate_id"] != report["gate_id"]:
        raise ValueError("gate changed during benchmark")
    medians = {name: statistics.median(times) for name, times in timings.items()}
    return {
        "status": "OK",
        "rounds": rounds,
        "batch_size": len(rows),
        "median_ns": medians,
        "speedup": medians["original"] / medians["native"],
        "scope": "fresh processes per batch, including transport and source startup (Go includes build); one warm-up pair excluded",
    }


def status(root):
    result = []
    if not root.is_dir():
        raise ValueError(f"no port directory: {root}")
    for directory in (
        [root]
        if (root / "record.json").is_file() or (root / "bridge.json").is_file()
        else sorted(root.iterdir())
    ):
        if directory.is_symlink() or not directory.is_dir():
            continue
        if not (directory / "record.json").is_file():
            if (directory / "bridge.json").is_file():
                result.append({"directory": str(directory), "status": "BRIDGED"})
            continue
        try:
            evidence = confidence(directory)
            result.append(
                {
                    "directory": str(directory),
                    "status": "PASS",
                    "mode": evidence["mode"],
                    "total": evidence["gate"]["total"],
                }
            )
        except (ValueError, KeyError, OSError, TypeError) as exc:
            result.append(
                {"directory": str(directory), "status": "BLOCKED", "reason": str(exc)}
            )
    if not result:
        raise ValueError("no port directories found")
    return {
        "status": "PASS"
        if all(item["status"] == "PASS" for item in result)
        else "FAIL",
        "ports": result,
    }
