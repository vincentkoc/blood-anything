"""Install the repository skill as a project copy in an isolated agent profile."""

import os
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = "blood-anything"


def install(sandbox):
    # macOS temp paths can be aliases; containment needs one physical root.
    sandbox = sandbox.resolve(strict=True)
    home = sandbox / "home"
    project = sandbox / "project"
    home.mkdir()
    project.mkdir()
    env = {
        **os.environ,
        "HOME": str(home),
        "CODEX_HOME": str(home / ".codex"),
        "XDG_CONFIG_HOME": str(home / ".config"),
        "DISABLE_TELEMETRY": "1",
        "DO_NOT_TRACK": "1",
        "npm_config_update_notifier": "false",
    }
    proc = subprocess.run(
        [
            "npx",
            "--yes",
            "skills@1.12.2",
            "add",
            str(ROOT),
            "--skill",
            SKILL,
            "--agent",
            "codex",
            "--copy",
            "--yes",
        ],
        check=False,
        capture_output=True,
        cwd=project,
        env=env,
        timeout=120,
    )
    if proc.returncode:
        raise SystemExit((proc.stdout + proc.stderr).decode(errors="replace")[-1500:])
    source = ROOT / "skills" / SKILL
    installed = project / ".agents" / "skills" / SKILL
    if (home / ".agents" / "skills" / SKILL).exists():
        raise SystemExit("unexpected global install")
    for path in source.rglob("*"):
        if path.is_file():
            target = installed / path.relative_to(source)
            if (
                not target.resolve().is_relative_to(project)
                or target.read_bytes() != path.read_bytes()
            ):
                raise SystemExit(f"missing or changed skill resource: {path.name}")
    text = (installed / "SKILL.md").read_text()
    for ref in re.findall(r"\]\((references/[^)]+)\)", text):
        path = installed / ref
        if not path.resolve().is_relative_to(installed) or not path.is_file():
            raise SystemExit(f"broken reference: {ref}")
    return installed


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="blood-skill-") as temp:
        install(Path(temp))
        print("Installed the project skill and verified all bundled resources.")
