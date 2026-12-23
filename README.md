# Blood Anything

Move a function to [Blood](https://github.com/anomalyco/blood), check it against the original, and run the binary that passed. Start from Python, JavaScript, TypeScript, Ruby or Go. You can also compare whole [CLI programs and local HTTP servers](docs/apps.md).

A shipping function charges 795 cents below $50. A port using `>` instead of `>=` passes all three examples. One extra cent exposes the bug.

```text
diff: PASS  3/3 match (3 recorded, 0 fresh, 0 near)
gate: FAIL  102/103 match (3 recorded, 50 fresh, 50 near)
seed: 42
{"group": "near", "args": [5000, false], "expected": 0, "actual": 795}
```

## Run a port

Use Python 3.11+, [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) with its bundled standard library, and Clang 16+ on `PATH`. Blood is pre-alpha. Other toolchain versions may change syntax or behavior. From the checkout, install with `uv tool install .` or `python3 -m pip install .` in a virtual environment. Run without installing by substituting `python3 -m blood_anything`.

```sh
blood-anything doctor
blood-anything analyze examples
blood-anything go examples/pricing.py shipping .ports/shipping \
  --from-tests examples/exercise.py --seed 42
# go: PASS  103/103 match (3 recorded, 50 fresh, 50 near)
blood-anything call .ports/shipping examples/cases.json
# results [795, 0, 0]
blood-anything confidence .ports/shipping
```

`go` builds a workspace, records real calls, drafts a simple Python expression, compiles it, and gates the native result. For other functions, supply `--port path/to/port.blood` or use the manual loop below. Each new recording needs a new directory. A failed gate leaves the workspace available for repair.

**Trusted local projects only.** The CLI executes modules, tests, builds and native programs without a sandbox. There is no model API or telemetry. Keep workspaces private. They contain source paths, inputs, answers and sometimes diagnostics. Use synthetic data for HTTP fixtures.

## Catch and repair the shipping bug

```sh
blood-anything bridge examples/pricing.py shipping .ports/repair \
  --cases examples/cases.json --port examples/wrong.blood
blood-anything record .ports/repair
blood-anything diff .ports/repair
blood-anything gate .ports/repair --seed 42   # expected exit 1

cp examples/shipping.blood .ports/repair/port.blood
cp examples/port_tests.blood .ports/repair/
blood-anything props .ports/repair examples/properties.json
blood-anything gate .ports/repair --seed 42
blood-anything gate .ports/repair             # new seed
blood-anything status .ports
```

`bridge` does not load the source. Review its starter cases or supply a JSON array of argument lists such as `[[4999,false],[7500,false],[0,true]]`. Omit `--port` for a typed stub and an agent brief in `PORT.md`. Implement `port` with no namespace or main. Leave the fixtures and original unchanged. The [agent skill](skills/blood-anything/SKILL.md) walks through the same process.

Already have examples for an unannotated function? The original command still infers types by observing the calls.

```sh
blood-anything record examples/pricing.mjs shipping examples/cases.json .ports/js
cp examples/shipping.blood .ports/js/port.blood
blood-anything build .ports/js
blood-anything gate .ports/js --json
```

## Source languages

| Source | Runtime | Types for bridge and go |
| --- | --- | --- |
| Python | Python 3.11+ | Scalar annotations or `--types` |
| JavaScript | Node 24+, named ESM exports | `--types 'i64,bool->i64'` |
| TypeScript | Node 24+, erasable types | Simple annotated exported functions or `--types` |
| Ruby | Ruby 2.6+, top-level methods | `--types` |
| Go | Go 1.19+, standalone source file | Named parameters and one scalar return |

```sh
blood-anything go examples/pricing.mts shipping .ports/ts --port examples/shipping.blood
blood-anything go examples/pricing.rb shipping .ports/rb --types 'i64,bool->i64' --port examples/shipping.blood
blood-anything go examples/pricing.go Shipping .ports/go --port examples/shipping.blood
```

The function contract covers synchronous calls of fixed positive arity, with one exact type per column and a single return type. Use booleans, UTF-8 strings without NUL inputs or signed 32-bit integers carried in Blood `i64`. For partial integer domains set `--int-range LOW HIGH` on `bridge` or `go`. The gate records the restriction and the bindings enforce it on every integer input. Exceptions, side effects, objects, floats and stateful behavior are outside this contract. Throws and unsupported probes block the check.

## What passed?

- [The gate](docs/gate.md) checks the recording, original, Blood build, optional native tests, fresh and mutated inputs, and any frozen properties. A pass covers the sampled inputs. It provides no theorem about unseen calls.
- [The rollout guide](docs/rollout.md) covers test capture, profiling, paired measurements, Python shadowing, explicit switch and rollback, and a standalone export with Node bindings.
- [The app guide](docs/apps.md) checks CLI streams and exit codes or HTTP status, selected headers and body bytes. It includes a [Blood server](examples/app/http) for two loopback routes.
- [The HTML example](examples/escape) compares a Blood escaper with Python's standard library on 406 calls, checking three properties on both sides.

All commands support `--json` after the command name (after the operation for `app`). Exit 0 indicates success, 1 a mismatch or blocked portfolio, 2 an invalid command, failed tool or unusable recording. A successful gate never switches callers by itself.

## Development

```sh
python3 -m unittest discover -v    # skips tests with missing runtimes
python3 scripts/verify.py          # fails on missing tools or skipped tests
blood-anything selftest            # 19 checks including planted bad ports
python3 scripts/smoke.py           # requires an installed CLI and Python package
```

Run the smoke script with a virtual environment on `PATH` containing the installed wheel. It works in a fresh directory and tests failure, repair, cutover, rollback, export, the HTML example and a full CLI build.

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything) and [lean-anything](https://github.com/saviorand/lean-anything). Independent implementation, unaffiliated with the Blood authors.
