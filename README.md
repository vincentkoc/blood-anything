![Blood’s red mascot points to a taller pulse on one of two otherwise matching monitors.](docs/assets/signal-check.jpg)

# Blood Anything

Move a function to [Blood](https://github.com/anomalyco/blood), check it against the original, and run the binary that passed. Start from Python, JavaScript, TypeScript, Ruby, Go or Rust. You can also compare whole [CLI programs and local HTTP servers](docs/apps.md).

A shipping function charges 795 cents below $50. A port using `>` instead of `>=` passes all three examples. One extra cent exposes the bug.

```text
diff: PASS  3/3 match (3 recorded, 0 fresh, 0 near)
gate: FAIL  102/103 match (3 recorded, 50 fresh, 50 near)
seed: 42
{"group": "near", "args": [5000, false], "expected": 0, "actual": 795}
```

## Install

Use **Node 24+**. Install directly from this repository with npx or Homebrew.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#main blood-anything --help

brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --HEAD vincentkoc/blood-anything/blood-anything
```

The npm package identity is `@vincentkoc/blood-anything`. Registry publication is pending. The Git commands above work independently of npm publication.

Homebrew includes [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) and its standard library. With npx, use `toolchain install NEW_DIR` and add that directory to `PATH`. Native checks also need Clang 16+. JavaScript and TypeScript ports work without Python. See [installation](docs/install.md) for supported platforms, offline installation and the optional Python SDK.

## Add the project skill

Run this from the project where you want the agent to work. It installs the repository skill into that project. Install the CLI separately using the commands above.

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

For offline installation from the CLI, use `blood-anything setup`. See [skill installation](docs/install.md#add-a-skill-to-one-project) for the pinned, telemetry-free local alternative.

Read the workflow offline with `blood-anything guide`. For a large migration, start with `blood-anything summary ROOT --view open` or [connect a read-only MCP client](docs/agents.md).

Try “Use $blood-anything to port shipping in pricing.py. Keep callers unchanged, build a standalone Blood library and report any missing cases.” Use `blood-anything brief DIR` to resume a conversion. [Try the skill exercises](docs/skill-evaluation.md) to evaluate a submitted port. A passing library export replays the approved inputs from a separate Blood consumer.


## Try it without a checkout

```sh
blood-anything demo first-port
blood-anything demo stock --example inventory --with-skill
blood-anything demo checkout --example shop
```

The first command catches the shipping mistake above, then checks a generated port against 103 calls. Run `node first-port/check.mjs` to exercise the exported client. The inventory example follows Rust errors through three functions. The shop builds a standalone command from two libraries and a reviewed Blood entry point. Try `./checkout/release/app guest expired`.

Use `--prepare-only` to inspect the inputs and commands before running any builds. See [the npx walkthrough](docs/install.md#run-without-a-checkout) for the full invocation and prerequisites.

## Run a port

Run these commands from a checkout containing the examples. For a local development install, use `npm ci --ignore-scripts` and replace `blood-anything` with `node bin/blood-anything.mjs`.

```sh
blood-anything doctor --build --language javascript
blood-anything plan examples
blood-anything convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
# convert: PASS  103/103 match (3 recorded, 50 fresh, 50 near)
blood-anything call .ports/shipping examples/cases.json
# results [795, 0, 0]
blood-anything confidence .ports/shipping
blood-anything library .ports/shipping packages/fees --name fees
```

`go` is an alias for `convert`. It records calls, translates supported syntax in six languages, compiles the port and checks the result. The [conversion guide](docs/conversion.md) explains the supported subset. For other functions, supply `--port path/to/port.blood` or use the manual loop below. Each new recording needs a new directory. A failed gate leaves the workspace available for repair.

**Trusted local projects only.** The CLI executes modules, tests, builds and native programs without a sandbox. There is no model API or telemetry. Keep workspaces private. They contain source paths, inputs, answers and sometimes diagnostics. Use synthetic data for HTTP fixtures.

## Migrate a project

The [shop walkthrough](docs/projects.md) goes from a mixed TypeScript and JavaScript project to a standalone Blood command. Review the two function boundaries and all eight command fixtures.

```sh
blood-anything project examples/shop
blood-anything batch examples/shop/manifest.json --dry-run
blood-anything batch examples/shop/manifest.json .ports/shop
blood-anything obligations examples/shop --workspaces .ports/shop
blood-anything compose .ports/shop examples/shop/checkout.blood .ports/checkout --name checkout
blood-anything app record examples/shop/commands.json .ports/shop-app
blood-anything app gate .ports/shop-app --package .ports/checkout
blood-anything app export .ports/shop-app .ports/shipping-release
.ports/shipping-release/app guest FREESHIP
```

Use `next` to find an unfinished boundary. A failed batch retains each workspace. After repairs, use `batch MANIFEST DIR --resume` to reuse passing gates and retry the others.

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

To implement an unannotated function by hand, record a set of calls to infer its signature.

```sh
blood-anything record examples/pricing.mjs shipping examples/cases.json .ports/js
cp examples/shipping.blood .ports/js/port.blood
blood-anything build .ports/js
blood-anything gate .ports/js --json
```

## Source languages

| Source | Runtime | Static types for bridge and convert |
| --- | --- | --- |
| Python | Python 3.11+ | Scalar annotations or `--types` |
| JavaScript | Node 24+, named ESM exports | `--types 'i64,bool->i64'` |
| TypeScript | Node 24+, erasable types | Simple annotated exported functions or `--types` |
| Ruby | Ruby 2.6+, top-level methods | `--types` |
| Go | Go 1.19+, standalone source file | Named parameters and one scalar return |
| Rust | `rustc` 1.63+, standalone Rust 2021 module | Public `fn` with scalar parameters and a scalar, `Option` or `Result` return |

```sh
blood-anything convert examples/pricing.mts shipping .ports/ts
blood-anything convert examples/pricing.rb shipping .ports/rb --types 'i64,bool->i64'
blood-anything convert examples/pricing.go Shipping .ports/go
blood-anything convert examples/pricing.rs shipping .ports/rs
```

The [Rust postage example](examples/rust) includes a private helper, string and integer patterns, branch thresholds and a separate Blood consumer. [Port a fallible quote](docs/rust-results.md) to check both the success and exact error payloads. The [three-function inventory example](docs/rust-results.md#keep-the-first-error) follows `?` through private helpers and checks which error wins.

For a trusted JS or TypeScript workload, the Node CLI can rank observed exports and record calls directly. Review [the limits of capture](docs/rollout.md#choose-and-record) first.

```sh
blood-anything worth-it examples examples/exercise.mjs --limit 5
blood-anything convert examples/pricing.mjs shipping .ports/traced --from-tests examples/exercise.mjs
```

For a Python workload, try `blood-anything convert examples/pricing.py shipping .ports/py --from-tests examples/exercise.py`. The optional Python SDK offers a separate entry point via `python3 -m blood_anything`. Keep each workspace on the frontend that created it.

The function contract covers synchronous calls of fixed positive arity, with one exact type per column and a single return type. Use booleans, UTF-8 strings without NUL inputs or signed 32-bit integers carried in Blood `i64`. The Rust frontend also accepts one layer of `Option` or `Result` around these return values. For partial integer domains set `--int-range LOW HIGH` on `bridge` or `go`. The gate records the restriction and the bindings enforce it on every integer input. Exceptions, side effects, objects, floats and stateful behavior are outside this contract. Throws and unsupported probes block the check.

## Try the port in a caller

For a locally installed Node package, import `bind` from `blood-anything` in the **consumer**. The [rollout guide](docs/rollout.md) shows the complete example. A wrapper starts on the original. `shadow` compares both results, `enable` switches that wrapper to one approved build and `disable` sends it back to the original. Each switch is explicit.

```sh
blood-anything bench .ports/shipping --batch-sizes 1,16,128,1024 --rounds 5
blood-anything shadow .ports/shipping
blood-anything route .ports/shipping
# Exercise the wrapped caller. Review any warnings before cutover.
blood-anything disable .ports/shipping
```

## What passed?

- [The gate](docs/gate.md) checks the recording, original, Blood build, optional native tests, fresh and mutated inputs, and any frozen properties. A pass covers the sampled inputs. It provides no theorem about unseen calls.
- [Two-job verification](docs/contracts.md) saves a private sample, then checks a Blood candidate or the exact exported client without the original runtime.
- [The rollout guide](docs/rollout.md) covers test capture, profiling, paired measurements, JS, TypeScript and Python shadowing, explicit switch and rollback, and a standalone export with Node bindings.
- [The app guide](docs/apps.md) checks CLI streams and exit codes or HTTP status, selected headers and body bytes. It includes a [Blood server](examples/app/http) for two loopback routes.
- [The HTML example](examples/escape) compares a Blood escaper with Python's standard library on 406 calls, checking three properties on both sides.

Browse [the command reference](docs/commands.md) or use `blood-anything help --json` for machine-readable usage. Add `--json` after a command to read its result. `mcp` uses standard output for the protocol. Exit 0 indicates success, 1 a mismatch or blocked portfolio, 2 an invalid command, failed tool or unusable recording. A successful gate never switches callers by itself.

## Challenge the result

```sh
blood-anything selftest
blood-anything drift .ports/shipping
blood-anything fuzz .ports/shipping --seed 123 --count 100
blood-anything canary .ports/shipping
blood-anything mutate .ports/shipping --limit 8
blood-anything report .ports/shipping --junit shipping.xml --markdown shipping.md
```

Use `drift DIR --source FILE` to compare a trusted revision with saved answers. `fuzz` replays the approved sequence and tries additional inputs outside it. Use `challenge DIR EXTRA_CASES.json` to try independent inputs against a current approval. Use `shrink DIR` before fixing a failing port. A discovered counterexample stays in future checks, including runs with a different seed. See [verifier controls](docs/verifier.md) for the scope of each result.

## Development

```sh
npm ci --ignore-scripts
npm test
npm run test:types
node bin/blood-anything.mjs selftest --all
node scripts/smoke_node.mjs        # isolated installation and native export
python3 -m unittest discover -v    # skips tests with missing runtimes
python3 scripts/verify.py          # fails on missing tools or skipped tests
python3 -m blood_anything selftest # 19 checks including planted bad ports
python3 scripts/smoke.py           # uses an installed wheel with the convert extra
python3 scripts/check_skill.py     # project-scoped installation in a temporary profile
```

Run the smoke script with a virtual environment on `PATH` containing the installed wheel. It works in a fresh directory and tests failure, repair, cutover, rollback, export, the HTML example and a full CLI build.

See [the migration checklist](docs/parity.md), [regressions for the 16 Mojo lessons](docs/verifier.md#regression-map-for-the-16-lessons) and [contributor guide](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md) for coverage, open work and how to test a change.

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) and [Mojo’s verifier retrospective](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Independent implementation, unaffiliated with the Blood authors.

Licensed under [MIT](LICENSE). See the [changelog](CHANGELOG.md) and [release procedure](docs/releasing.md).
