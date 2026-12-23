import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

from . import cases, runtime, sources, workflow


def parser():
    p = argparse.ArgumentParser(
        prog="blood-anything",
        description="Check native Blood ports against trusted source functions.",
    )
    commands = p.add_subparsers(dest="command", required=True)
    commands.add_parser("doctor", help="locate Blood, Clang and optional Node")
    scan = commands.add_parser("analyze", help="rank candidates without running them")
    scan.add_argument("root", type=Path, nargs="?", default=Path.cwd())
    rec = commands.add_parser(
        "record", help="run a source function and scaffold its Blood port"
    )
    rec.add_argument(
        "--draft",
        action="store_true",
        help="translate a simple Python return expression",
    )
    rec.add_argument("source", type=Path)
    rec.add_argument("function")
    rec.add_argument("cases", type=Path, help="JSON array of argument arrays")
    rec.add_argument("directory", type=Path, help="new port directory")
    for cmd, help_text in [
        ("build", "compile the typed runner"),
        ("diff", "replay recorded calls"),
        ("gate", "compare recorded, fresh and mutated inputs"),
    ]:
        sub = commands.add_parser(cmd, help=help_text)
        sub.add_argument("directory", type=Path)
        if cmd == "gate":
            sub.add_argument("--seed", type=int)
            sub.add_argument(
                "--count",
                type=int,
                default=50,
                help="up to N per held-out group (1–1000)",
            )
    call = commands.add_parser(
        "call", help="run the last passing binary on a JSON batch"
    )
    call.add_argument("directory", type=Path)
    call.add_argument("cases", type=Path)
    for cmd, help_text in [
        ("shadow", "compare bound Python calls while returning original answers"),
        ("enable", "switch bound Python calls to the gated binary"),
        ("disable", "route bound calls back to the original"),
    ]:
        sub = commands.add_parser(cmd, help=help_text)
        sub.add_argument("directory", type=Path)
    for sub in commands.choices.values():
        sub.add_argument("--json", action="store_true", help="machine-readable result")
    return p


def dispatch(args):
    if args.command == "doctor":
        tools = {k: shutil.which(k) for k in ("blood", "clang", "node")}
        return {
            "status": "OK" if tools["blood"] and tools["clang"] else "MISSING",
            "tools": tools,
        }
    if args.command == "analyze":
        if not args.root.is_dir():
            raise ValueError(f"not found: {args.root}")
        return {"status": "OK", "candidates": sources.analyze(args.root)}
    if args.command == "record":
        return workflow.record(
            args.source, args.function, args.cases, args.directory, args.draft
        )
    if args.command == "call":
        return {
            "status": "OK",
            "results": runtime.call(args.directory, cases.load(args.cases)),
        }
    modes = {"shadow": "shadow", "enable": "native", "disable": "original"}
    if args.command in modes:
        return runtime.switch(args.directory, modes[args.command])
    return workflow.check(
        args.directory,
        args.command,
        getattr(args, "count", 0),
        getattr(args, "seed", None),
    )


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        report = dispatch(args)
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.SubprocessError,
    ) as exc:
        report = {"status": "ERROR", "error": str(exc)}
        if getattr(args, "seed", None) is not None:
            report["seed"] = args.seed
    status = report["status"]
    if args.json:
        print(json.dumps(report))
    elif status == "ERROR":
        print(f"error: {report['error']}", file=sys.stderr)
    elif "candidates" in report:
        for c in report["candidates"]:
            print(
                f"{c['path']}:{c['line']}  {c['name']}({', '.join(c['params'])})  {', '.join(c['risks'])}"
            )
        print(f"{len(report['candidates'])} candidates")
    elif "groups" in report:
        counts = ", ".join(f"{v} {k}" for k, v in report["groups"].items())
        print(
            f"{args.command}: {status}  {report['matched']}/{report['total']} match ({counts})"
        )
        if "seed" in report:
            print(f"seed: {report['seed']}")
        if "first_mismatch" in report:
            print(json.dumps(report["first_mismatch"]))
    else:
        print(json.dumps(report, indent=2))
    return {"FAIL": 1, "ERROR": 2, "MISSING": 2}.get(status, 0)
