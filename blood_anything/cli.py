import argparse
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

from . import (
    app,
    bridge,
    cases,
    evidence,
    library,
    planning,
    properties,
    runtime,
    selftest,
    sources,
    workflow,
    workload,
)


def parser():
    p = argparse.ArgumentParser(
        prog="blood-anything",
        description="Check native Blood ports against trusted source functions.",
    )
    commands = p.add_subparsers(dest="command", required=True)
    commands.add_parser(
        "doctor", help="check native tools and optional source runtimes"
    )
    commands.add_parser(
        "selftest", help="run planted failures and a good port end to end"
    )
    scan = commands.add_parser("analyze", help="rank candidates without running them")
    scan.add_argument("root", type=Path, nargs="?", default=Path.cwd())
    inspect = commands.add_parser(
        "plan",
        help="classify automatic, assisted and unsupported functions without executing them",
    )
    inspect.add_argument("root", type=Path, nargs="?", default=Path.cwd())
    inspect.add_argument("--function")
    inspect.add_argument("--types", help="scalar signature for a selected function")
    resume = commands.add_parser(
        "brief", help="inspect a port and its next step without running it"
    )
    resume.add_argument("directory", type=Path)
    profile = commands.add_parser(
        "worth-it", help="profile Python candidates and estimate speedup ceilings"
    )
    profile.add_argument("root", type=Path)
    profile.add_argument("script", type=Path)
    for name, help_text in [
        ("bridge", "scaffold a typed port without running the original"),
        ("convert", "translate one function, compile it and check the result"),
    ]:
        setup = commands.add_parser(
            name, aliases=["go"] if name == "convert" else [], help=help_text
        )
        setup.add_argument("source", type=Path)
        setup.add_argument("function")
        setup.add_argument("directory", type=Path)
        setup.add_argument(
            "--types", help="override inferred types, e.g. i64,bool->i64"
        )
        setup.add_argument(
            "--cases", type=Path, help="use these inputs instead of starter samples"
        )
        setup.add_argument(
            "--int-range",
            type=int,
            nargs=2,
            metavar=("LOW", "HIGH"),
            help="freeze an inclusive range for all integer inputs",
        )
        impl = setup.add_mutually_exclusive_group()
        impl.add_argument(
            "--draft",
            action="store_true",
            help="translate supported scalar source code",
        )
        impl.add_argument(
            "--port", type=Path, help="supply an existing Blood implementation"
        )
        if name == "convert":
            setup.add_argument(
                "--tests", type=Path, help="run these Blood tests in the gate"
            )
            setup.add_argument(
                "--props", type=Path, help="freeze these named properties before gating"
            )
            setup.add_argument(
                "--from-tests", type=Path, help="record calls from a Python script"
            )
            setup.add_argument("--seed", type=int)
            setup.add_argument("--count", type=int, default=50)
    rec = commands.add_parser(
        "record", help="run a source function and scaffold its Blood port"
    )
    rec.add_argument(
        "--draft",
        action="store_true",
        help="translate supported scalar source code",
    )
    rec.add_argument(
        "--from-tests", type=Path, help="record calls into a bridged directory"
    )
    rec.add_argument("source", type=Path, help="source file, or a bridged directory")
    rec.add_argument("function", nargs="?")
    rec.add_argument(
        "cases", nargs="?", type=Path, help="JSON array of argument arrays"
    )
    rec.add_argument("directory", nargs="?", type=Path, help="new port directory")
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
    for name, help_text in [
        ("coverage", "inspect recorded input and result diversity"),
        ("confidence", "verify the current receipt and describe its limits"),
        ("status", "check one port or all ports directly below a directory"),
        ("bench", "time paired, verified original and native batches"),
    ]:
        report = commands.add_parser(name, help=help_text)
        report.add_argument("directory", type=Path)
        if name == "bench":
            report.add_argument("--rounds", type=int, default=5)
            report.add_argument("--cases", type=Path)
    props = commands.add_parser(
        "props", help="check and freeze named properties on recorded answers"
    )
    props.add_argument("directory", type=Path)
    props.add_argument("rules", type=Path)
    export = commands.add_parser(
        "export", help="copy the approved executable, contract and Node binding"
    )
    export.add_argument("directory", type=Path)
    export.add_argument("destination", type=Path)
    lib = commands.add_parser(
        "library", help="verify and export an independent Blood source package"
    )
    lib.add_argument("directory", type=Path)
    lib.add_argument("destination", type=Path)
    lib.add_argument("--name", default="converted", help="Blood package and namespace")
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
    applications = commands.add_parser(
        "app", help="record and compare CLI or loopback HTTP behavior"
    )
    operations = applications.add_subparsers(dest="action", required=True)
    capture = operations.add_parser("record")
    capture.add_argument("manifest", type=Path)
    capture.add_argument("directory", type=Path)
    for name in ("gate", "replay"):
        compare = operations.add_parser(name)
        compare.add_argument("directory", type=Path)
        target = compare.add_mutually_exclusive_group(required=True)
        target.add_argument("--binary", type=Path)
        target.add_argument("--package", type=Path)
        target.add_argument("--port", type=int)
    for sub in dict.fromkeys(
        [*commands.choices.values(), *operations.choices.values()]
    ):
        if sub is applications:
            continue
        sub.add_argument("--json", action="store_true", help="machine-readable result")
    return p


def dispatch(args):
    if args.command == "app":
        if args.action == "record":
            return app.record(args.manifest, args.directory)
        return app.check(
            args.directory,
            package=args.package,
            binary=args.binary,
            port=args.port,
            gate=args.action == "gate",
        )
    if args.command == "selftest":
        return selftest.run()
    if args.command == "doctor":
        tools = {k: shutil.which(k) for k in ("blood", "clang", "node", "ruby", "go")}
        versions = {"python": sys.version.split()[0]}
        for name, path in tools.items():
            if path:
                try:
                    version = (
                        subprocess.check_output(
                            [path, "version" if name == "go" else "--version"],
                            stderr=subprocess.STDOUT,
                            timeout=10,
                        )
                        .decode()
                        .splitlines()
                    )
                    if version:
                        versions[name] = version[0]
                except (OSError, subprocess.SubprocessError, UnicodeError):
                    continue
        return {
            "status": "OK"
            if "blood" in versions and "clang" in versions
            else "MISSING",
            "tools": tools,
            "versions": versions,
            "automatic_translation": {
                "python": True,
                **{
                    name: importlib.util.find_spec("tree_sitter") is not None
                    and importlib.util.find_spec(f"tree_sitter_{name}") is not None
                    for name in ("javascript", "typescript", "ruby", "go")
                },
            },
        }
    if args.command == "plan":
        return planning.plan(args.root, args.function, args.types)
    if args.command == "brief":
        return planning.brief(args.directory)
    if args.command == "analyze":
        if not args.root.exists():
            raise ValueError(f"not found: {args.root}")
        return {"status": "OK", "candidates": sources.analyze(args.root)}
    if args.command == "worth-it":
        return workload.profile(args.root, args.script)
    if args.command == "bridge":
        return bridge.create(
            args.source,
            args.function,
            args.directory,
            args.types,
            args.cases,
            args.draft,
            args.port,
            args.int_range,
        )
    if args.command in ("convert", "go"):
        return workflow.convert(
            args.source,
            args.function,
            args.directory,
            explicit=args.types,
            inputs=args.cases,
            script=args.from_tests,
            port=args.port,
            limits=args.int_range,
            tests=args.tests,
            rules=args.props,
            count=args.count,
            seed=args.seed,
        )
    if args.command == "record":
        if not args.function and not args.draft:
            return bridge.record_existing(args.source, args.from_tests)
        if args.from_tests:
            raise ValueError("use record DIR --from-tests SCRIPT after bridge")
        if not args.directory:
            raise ValueError("expected record DIR or record SOURCE FUNCTION CASES DIR")
        return workflow.record(
            args.source, args.function, args.cases, args.directory, args.draft
        )
    reports = {
        "coverage": evidence.coverage,
        "status": evidence.status,
        "confidence": evidence.confidence,
    }
    if args.command in reports:
        return reports[args.command](args.directory)
    if args.command == "bench":
        return evidence.bench(
            args.directory, args.rounds, cases.load(args.cases) if args.cases else None
        )
    if args.command == "props":
        return properties.freeze(args.directory, args.rules)
    if args.command == "export":
        return runtime.export(args.directory, args.destination)
    if args.command == "library":
        return library.export(args.directory, args.destination, args.name)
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
    elif "entries" in report:
        for note in report["skipped"]:
            print(
                f"skipped           {note['path']}  {note['reason']}", file=sys.stderr
            )
        for entry in report["entries"]:
            print(
                f"{entry['decision']:<17} {entry['path']}:{entry['line']} {entry['name']}  {entry['reason']}"
            )
        print(
            ", ".join(f"{n} {key}" for key, n in report["counts"].items())
            or "no candidates"
        )
    elif "stage" in report:
        print(f"{report['function']}  {report['stage']}  {report['reason']}")
        for warning in report.get("coverage_warnings", []):
            print(f"recording: {warning}")
        if report["argv"]:
            import shlex

            print(shlex.join(report["argv"]))
    elif "candidates" in report:
        for c in report["candidates"]:
            print(
                f"{c['path']}:{c['line']}  {c['name']}({', '.join(c['params'])})  {', '.join(c['risks'])}"
            )
        print(f"{len(report['candidates'])} candidates")
    elif "groups" in report:
        counts = ", ".join(f"{v} {k}" for k, v in report["groups"].items())
        notice = ""
        if report.get("int_range"):
            low, high = cases.validate_range([], report["int_range"])
            if (low, high) != cases.validate_range([], None):
                notice = f" [integer inputs {low}..{high}]"
        print(
            f"{args.command}: {status}  {report['matched']}/{report['total']} match ({counts}){notice}"
        )
        if "seed" in report:
            print(f"seed: {report['seed']}")
        if "first_violation" in report:
            print(json.dumps(report["first_violation"]))
        if "first_mismatch" in report:
            print(json.dumps(report["first_mismatch"]))
    else:
        print(json.dumps(report, indent=2))
    return {"FAIL": 1, "ERROR": 2, "MISSING": 2}.get(status, 0)
