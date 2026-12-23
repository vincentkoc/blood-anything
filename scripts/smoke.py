"""Run the installed CLI from a clean directory without a checkout on sys.path."""

import json
import shutil
import subprocess
import tempfile
from pathlib import Path


def main():
    with tempfile.TemporaryDirectory(prefix="blood-smoke-") as tmp:
        root = Path(tmp)
        shutil.copytree(
            Path(__file__).resolve().parents[1] / "examples", root / "examples"
        )

        def cli(*args, exit_code=0):
            result = subprocess.run(
                ["blood-anything", *args, "--json"],
                cwd=root,
                capture_output=True,
                check=False,
                timeout=180,
            )
            if result.returncode != exit_code:
                raise SystemExit(
                    (result.stdout + result.stderr).decode(errors="replace")
                )
            return json.loads(result.stdout)

        doctor = cli("doctor")
        if not all(doctor["automatic_translation"].values()):
            raise SystemExit("wheel smoke requires the convert extra")
        plan = cli(
            "plan",
            "examples/pricing.mjs",
            "--function",
            "shipping",
            "--types",
            "i64,bool->i64",
        )
        if plan["counts"] != {"automatic": 1}:
            raise SystemExit("could not plan JavaScript conversion")
        generated = cli(
            "convert",
            "examples/pricing.mjs",
            "shipping",
            "js",
            "--cases",
            "examples/cases.json",
            "--seed",
            "7",
        )
        if generated["translation"] != "automatic" or generated["matched"] != 103:
            raise SystemExit("incomplete automatic conversion")
        if cli("brief", "js")["stage"] != "passed":
            raise SystemExit("failed to resume approved conversion")
        package = cli("library", "js", "fees", "--name", "fees")
        if package["consumer_matches"] != 103:
            raise SystemExit("independent library output differed")
        cli(
            "bridge",
            "examples/pricing.py",
            "shipping",
            "work",
            "--port",
            "examples/wrong.blood",
        )
        cli("record", "work", "--from-tests", "examples/exercise.py")
        cli("diff", "work")
        failed = cli("gate", "work", "--seed", "42", exit_code=1)
        if failed["first_mismatch"]["args"] != [5000, False]:
            raise SystemExit("wrong counterexample")
        cli("enable", "work", exit_code=2)
        shutil.copyfile(root / "examples/shipping.blood", root / "work/port.blood")
        shutil.copyfile(
            root / "examples/port_tests.blood", root / "work/port_tests.blood"
        )
        cli("props", "work", "examples/properties.json")
        passed = cli("gate", "work", "--seed", "42")
        if passed["matched"] != 103 or not passed["native_tests"]:
            raise SystemExit("incomplete native check")
        for mode in ("shadow", "enable", "disable"):
            cli(mode, "work")
            subprocess.run(
                [
                    "python3",
                    "-c",
                    (
                        "from blood_anything import bind; from examples.pricing import shipping; "
                        "fee = bind(shipping, 'work'); raise SystemExit(int(fee(5000, False) != 0 or fee(4999, False) != 795))"
                    ),
                ],
                check=True,
                cwd=root,
                timeout=30,
            )
        cli("export", "work", "bundle")
        subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                "import {port} from './bundle/index.mjs'; if(port(4999,false)!==795) process.exit(1);",
            ],
            check=True,
            cwd=root,
            timeout=30,
        )
        cli(
            "bridge",
            "examples/escape/escape.py",
            "escape",
            "html",
            "--port",
            "examples/escape/port.blood",
            "--cases",
            "examples/escape/cases.json",
        )
        cli("record", "html")
        cli("props", "html", "examples/escape/properties.json")
        escaped = cli("gate", "html", "--count", "200", "--seed", "42")
        if escaped["matched"] != 406 or len(escaped["properties"]) != 3:
            raise SystemExit("incomplete html.escape coverage")
        cli("app", "record", "examples/app/cli.json", "greeter")
        cli("app", "gate", "greeter", "--package", "examples/app/blood")
        print(
            "Installed wheel passed: planning, automatic JS, Blood library, counterexample, repair, properties, native tests, routing, export, html.escape, app"
        )


if __name__ == "__main__":
    main()
