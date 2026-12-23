"""Run every integration test and make missing tools or skipped tests fatal."""

import shutil
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    missing = [
        name
        for name in ("blood", "clang", "node", "go", "ruby")
        if not shutil.which(name)
    ]
    if missing:
        raise SystemExit(f"missing tools: {', '.join(missing)}")
    sys.path.insert(0, str(ROOT))
    suite = unittest.defaultTestLoader.discover(
        str(ROOT / "tests"), top_level_dir=str(ROOT)
    )
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return int(
        not result.wasSuccessful() or bool(result.skipped) or result.testsRun == 0
    )


if __name__ == "__main__":
    sys.exit(main())
