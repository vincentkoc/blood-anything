![Blood’s red mascot points to a taller pulse on one of two otherwise matching monitors.](docs/assets/signal-check.jpg)

# Blood Anything

Port a function to [Blood](https://github.com/anomalyco/blood) and check the native binary against the program it replaces. Start with Python, JavaScript or TypeScript. No model API, no runtime dependencies beyond the tools below, no automatic cutover.

**A compiling port can still charge the wrong price.** The example offers free shipping at $50. A port using `>` instead of `>=` passes all three recorded calls. Changing one input by one cent catches it:

```text
diff: PASS  3/3 match (3 recorded, 0 fresh, 0 near)
gate: FAIL  102/103 match (3 recorded, 50 fresh, 50 near)
seed: 42
{"group": "near", "args": [5000, false], "expected": 0, "actual": 795}
```

## Try it

Use Python 3.11+, [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) and Clang 16+ on `PATH`. Blood is pre-alpha; other versions may change syntax. For JS/TS use Node 24+ with ESM and erasable TypeScript. Linux x86-64 is the tested platform.

From this checkout, `uv tool install .` or `python3 -m pip install .` installs the CLI. Alternatively replace `blood-anything` with `python3 -m blood_anything` throughout, no install needed.

```sh
blood-anything doctor
blood-anything analyze examples
blood-anything record examples/pricing.py shipping examples/cases.json .ports/shipping --draft
cat .ports/shipping/port.blood
blood-anything gate .ports/shipping --seed 42
# gate: PASS  103/103 match (3 recorded, 50 fresh, 50 near)
```

Now exercise the failure path on the JS original:

```sh
blood-anything record examples/pricing.mjs shipping examples/cases.json .ports/js
cp examples/wrong.blood .ports/js/port.blood
blood-anything diff .ports/js
blood-anything gate .ports/js --seed 42   # intentional exit 1
cp examples/shipping.blood .ports/js/port.blood
blood-anything gate .ports/js --seed 42 --json
```

## Port your own function

1. **Find a small pure function.** `analyze DIR` ranks candidates by risk count. Python uses the AST; JS/TS export detection is heuristic. Discovery skips unreadable files and does not load the project. No flags is not a purity guarantee.
2. **Record calls.** `record SOURCE NAME CASES NEW_DIR` executes the original and writes a typed `port.blood` stub, `PORT.md` for your coding agent, a copy of the cases and `record.json`. Cases are a nonempty JSON array of positional argument lists, e.g. `[[4999,false],[7500,false],[0,true]]`. Use a new directory to re-record; never edit the baseline to force a pass.
3. **Implement `port`.** Give the agent the generated `PORT.md` or do it yourself. Optional `--draft` lowers simple Python single-return expressions: positional arguments, integer/boolean constants, `+ - *`, comparisons, boolean logic and conditionals. It rejects unsupported syntax rather than guessing. Check integer overflow and semantics yourself. `build DIR` compiles a disposable typed executable without running the source function again.
4. **Compare.** `diff DIR` rechecks the original baseline and runs the compiled port. `gate DIR` adds up to 50 fresh inputs and 50 one-argument mutations, disjoint from the recordings and each other. `--count 200` changes both budgets (1–1000). Small domains may exhaust early. Use `--seed N` to reproduce a run with the same Python/tool versions; omit for a new seed. Run another seed after fixing a mismatch.
5. **Decide.** Each check builds in a clean directory. The runner reads JSON and returns one typed value per call; it has no source fallback. `--json` on a check includes compiler, input, recording, source and port fingerprints. Exit 0 means success, 1 a behavior mismatch, 2 an invalid or failed check. A match is sample evidence, not a proof. Review and switch callers separately.

## Contract and limits

- Trusted local code only. Recording and checking execute source modules; compilation and native runs are not sandboxed. Inspect code before running. Keep recordings private: they contain real inputs, outputs and a relative path to the original. No model or remote analysis service is called.
- Fixed positive arity, synchronous functions, one type per input column and a single result type: booleans, UTF-8 strings (no NUL inputs), or signed 32-bit integers carried by Blood `i64`. No floats, objects, optional arguments, exception equivalence, side effects or environment-dependent behavior. A throw or unsupported result on a probe blocks the check; it is not discarded.
- Source file and recorded calls are checked for drift. Imports, environment and toolchains are not locked by the recording. Keep dependencies stable. The original must accept generated values across its declared scalar domain. No attempt to prove a port honest or defend against a hostile implementation.

## Development

`python3 -m unittest discover -v` runs the suite. Native tests require `blood` and `clang` on `PATH`; JS/TS tests need Node. Check skipped tests before claiming full coverage.

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything) and [lean-anything](https://github.com/saviorand/lean-anything). Independent implementation; not affiliated with the Blood authors.
