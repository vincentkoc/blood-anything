import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from blood_anything.sources import analyze, observe

NODE = shutil.which("node")
SCALARS = [[True], [False], [0], [1], [-(2**31)], [2**31 - 1], ['"\nñ 🐾\0']]


class SourceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def write(self, relative, code):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(code, encoding="utf-8")
        return path

    def test_static_discovery_and_ranking(self):
        self.write(
            "app.py",
            """raise RuntimeError('must not execute')
def noisy(n):
    print(n)
    return n
def add(a: int, /, b: int) -> int:
    return a + b
class Scope:
    def method(self): pass
async def later(): pass
""",
        )
        self.write(
            "src/math.ts",
            """// export function fake(x) {}
const example = `export function fake(x) {}`;
/* export function fake(x) {} */
export function twice(
    n: number,
): number { return n * 2; }
export const less = (a: number, b: number): boolean => a < b;
function privateName() {}
export async function request(u: string) { return fetch(u); }
""",
        )
        self.write("src/id.js", "export const id = x => x;")
        self.write("bad.py", "def (")
        rows = analyze(self.root)
        self.assertEqual(rows, analyze(self.root))
        self.assertEqual(
            rows[0],
            {
                "path": "app.py",
                "name": "add",
                "line": 5,
                "params": ["a", "b"],
                "risks": [],
            },
        )
        self.assertEqual(
            [row["name"] for row in rows if not row["risks"]],
            ["add", "id", "twice", "less"],
        )
        self.assertCountEqual(
            [row["name"] for row in rows if row["risks"]], ["noisy", "later", "request"]
        )
        self.assertEqual(
            rows[2],
            {
                "path": "src/math.ts",
                "name": "twice",
                "line": 4,
                "params": ["n"],
                "risks": [],
            },
        )
        self.assertEqual(rows[3]["params"], ["a", "b"])

    def test_skip_dependencies_generated_hidden_and_symlinks(self):
        code = "def f(): return True"
        for directory in [
            ".git",
            "vendor",
            "node_modules",
            "venv",
            "dist",
            "generated",
            "__pycache__",
        ]:
            self.write(f"{directory}/skip.py", code)
        for file in [".private.py", "foo.generated.py", "messages_pb2.py"]:
            self.write(file, code)
        self.write("skip.py", "# @generated\n" + code)
        for file in ["min.min.js", "types.d.ts", "foo.generated.ts"]:
            self.write(file, "export function go() { return true; }")
        (self.root / "linked.py").symlink_to(self.root / ".private.py")
        link = self.root / "linked"
        link.symlink_to(self.root / "vendor", target_is_directory=True)
        self.assertEqual(analyze(self.root), [])
        self.assertEqual(analyze(link), [])

    def test_python_package_imports_and_isolation(self):
        self.write("pkg/__init__.py", "")
        self.write("pkg/helper.py", "step = 2")
        self.write("pkg/sibling.py", "start = 10")
        source = self.write(
            "pkg/main.py",
            """from .helper import step
from sibling import start
def advance(n):
    global start
    start += n * step
    return start
""",
        )
        self.assertEqual(observe(source, "advance", [[1], [2]]), [12, 16])
        self.assertEqual(observe(source, "advance", [[1]]), [12])

    def test_python_scalar_roundtrip(self):
        source = self.write("a file.py", "def echo(x, /): return x")
        values = observe(source, "echo", SCALARS)
        self.assertEqual(values, [x for (x,) in SCALARS])
        self.assertEqual(list(map(type, values)), [type(x) for (x,) in SCALARS])

    def test_invalid_inputs(self):
        source = self.write("ignore.py", "def f(x): return True")
        for value in [
            None,
            1.0,
            float("nan"),
            float("inf"),
            -(2**31) - 1,
            2**31,
            2**53 + 1,
            [],
            {},
            "\ud800",
        ]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                observe(source, "f", [[value]])

    def test_python_rejects_nonportable_values_and_bad_calls(self):
        source = self.write(
            "errors.py",
            """def f(x):
    return [None, [], {}, 1.0, float('nan'), float('inf'), 2**31, -2**31-1, 2**60][x]
def bad(): raise RuntimeError('crash')
def variadic(*xs): return 1
""",
        )
        invalid_calls = [[i] for i in range(9)] + [[], [0, 1]]
        for args in invalid_calls:
            with self.subTest(args=args), self.assertRaises(ValueError):
                observe(source, "f", [args])
        for name in ["bad", "variadic", "missing"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                observe(source, name, [[]])

    def test_stdout_early_exit_and_timeout(self):
        for n, code in enumerate(
            ["print('')", "print('noise')", "print('[1]'); raise SystemExit(0)"]
        ):
            path = self.write(f"noisy{n}.py", code + "\ndef f(): return 1")
            with self.subTest(code=code), self.assertRaises(ValueError):
                observe(path, "f", [[]])
        path = self.write("slow.py", "import time\ndef f(): time.sleep(10)")
        with self.assertRaisesRegex(ValueError, "timed out"):
            observe(path, "f", [[]], timeout=0.1)

    @unittest.skipUnless(NODE, "Node not installed")
    def test_javascript_module_and_scalars(self):
        self.write("helper.mjs", "export const id = x => x;")
        source = self.write(
            "a #1.mjs",
            """import {id} from './helper.mjs';
export function echo(x) { return id(x); }
let count = 0;
export const next = () => ++count;
""",
        )
        values = observe(source, "echo", SCALARS)
        self.assertEqual(values, [x for (x,) in SCALARS])
        self.assertEqual(list(map(type, values)), [type(x) for (x,) in SCALARS])
        self.assertEqual(observe(source, "next", [[], []]), [1, 2])
        self.assertEqual(observe(source, "next", [[]]), [1])

    @unittest.skipUnless(NODE, "Node not installed")
    def test_javascript_rejects_lossy_values_arity_and_errors(self):
        source = self.write(
            "errors.mjs",
            """export function f(x) {
    return [null, undefined, NaN, Infinity, 1.5, -0, 2147483648, -2147483649,
            9007199254740993, 1n, [], {}, {toJSON: () => 1}][x];
}
export function fail() { throw Error('crash'); }
export const noise = () => { console.log(''); return 1; };
export const rest = (...xs) => xs.length;
export const ignored = x => 42;
""",
        )
        for i in range(13):
            with self.subTest(i=i), self.assertRaises(ValueError):
                observe(source, "f", [[i]])
        for name in ["fail", "noise", "rest", "ignored", "unknown"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                observe(source, name, [[]])
        with self.assertRaises(ValueError):
            observe(source, "ignored", [[1, 2]])

    @unittest.skipUnless(NODE, "Node not installed")
    def test_builtin_typescript(self):
        probe = 'process.exit(process.allowedNodeEnvironmentFlags.has("--experimental-strip-types") ? 0 : 1)'
        if subprocess.run([NODE, "-e", probe], check=False).returncode:
            self.skipTest("Node lacks built-in TypeScript support")
        self.write("package.json", '{"type":"module"}')
        self.write("math.mts", "export const step: number = 2;")
        source = self.write(
            "main.ts",
            """import {step} from './math.mts';
export function add(x: number): number { return x + step; }
""",
        )
        self.assertEqual(observe(source, "add", [[3]]), [5])


if __name__ == "__main__":
    unittest.main()
