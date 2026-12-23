import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import check_skill


class SkillInstallation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.source = self.base / "source" / "skills" / check_skill.SKILL
        self.source.mkdir(parents=True)
        (self.source / "references").mkdir()
        (self.source / "references" / "guide.md").write_text("A guide.\n")
        (self.source / "SKILL.md").write_text(
            "# Test skill\n\n[Guide](references/guide.md)\n"
        )
        self.sandbox = self.base / "sandbox"
        self.sandbox.mkdir()

    def copy_skill(self, command, **kwargs):
        installed = kwargs["cwd"] / ".agents" / "skills" / check_skill.SKILL
        shutil.copytree(self.source, installed)
        return subprocess.CompletedProcess(command, 0, b"", b"")

    def install(self, sandbox, runner=None):
        with (
            patch.object(check_skill, "ROOT", self.source.parents[1]),
            patch.object(
                check_skill.subprocess, "run", side_effect=runner or self.copy_skill
            ),
        ):
            return check_skill.install(sandbox)

    def test_accepts_physical_root(self):
        installed = self.install(self.sandbox)
        self.assertEqual(
            installed, self.sandbox / "project/.agents/skills/blood-anything"
        )

    def test_accepts_symlinked_root(self):
        alias = self.base / "alias"
        alias.symlink_to(self.sandbox, target_is_directory=True)
        installed = self.install(alias)
        self.assertEqual(
            installed, self.sandbox / "project/.agents/skills/blood-anything"
        )

    def test_rejects_resource_outside_project(self):
        def escape(command, **kwargs):
            result = self.copy_skill(command, **kwargs)
            installed = kwargs["cwd"] / ".agents" / "skills" / check_skill.SKILL
            resource = installed / "SKILL.md"
            resource.unlink()
            resource.symlink_to(self.source / "SKILL.md")
            return result

        with self.assertRaisesRegex(SystemExit, "missing or changed skill resource"):
            self.install(self.sandbox, escape)

    def test_rejects_reference_outside_installed_skill(self):
        (self.source / "SKILL.md").write_text(
            "# Test skill\n\n[Guide](references/../../outside.md)\n"
        )

        def escape(command, **kwargs):
            result = self.copy_skill(command, **kwargs)
            (kwargs["cwd"] / ".agents" / "skills" / "outside.md").write_text("Outside.")
            return result

        with self.assertRaisesRegex(SystemExit, "broken reference"):
            self.install(self.sandbox, escape)
