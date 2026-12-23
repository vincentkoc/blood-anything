# Contributing to Blood Anything

Start with the [supported boundaries and open work](docs/parity.md). Keep a change small enough to explain which behavior it adds, which observable mistake it catches and which inputs it still rejects. Match each change with its regression tests and update the relevant guide.

## Set up a checkout

Use Node 24 or newer. The [installation guide](docs/install.md) covers Blood 0.0.19, Clang, the source runtimes and distribution. Keep generated workspaces under `.ports/`. Use synthetic data for fixtures. An observer executes the original and the gate executes the candidate. Only run code you trust.

```sh
npm ci --ignore-scripts
node bin/blood-anything.mjs doctor --build --language rust
node bin/blood-anything.mjs demo .ports/first --example inventory
```

Use a fresh name for each run. For a static change, `plan`, `projects`, `summary` and `demo --prepare-only` work without the compiler. For a single driver or CLI change, run the corresponding test file first.

```sh
node --test tests/node/portable.test.mjs
npm run format:check
npm run docs:check
npm run test:types
```

Update public usage in the command declaration, then regenerate the reference with `node scripts/command_reference.mjs --write`. The guides check validates local links and literal shell examples without executing them.

## Trace a change

| Area | Start here | Evidence to add |
| --- | --- | --- |
| Discovery | `cli/syntax.mjs`, `cli/plan.mjs`, `cli/project.mjs` | A fixture with no runtime execution, a reason for refusal and a matching bridge decision |
| Conversion | `cli/translate.mjs` and `cli/rust/` | A real original, generated Blood and an explicit expected result at a boundary |
| Observation | `cli/observe.mjs` and `blood_anything/drivers/` | Exact values, malformed output, nonzero exit and unexpected output |
| Approval | `cli/workspace.mjs`, `cli/gate.mjs` and `cli/verifier.mjs` | A good control, a planted fault, an interrupted recheck and refusal to reuse stale evidence |
| Delivery | `cli/deliver.mjs`, `cli/library.mjs`, `cli/portable.mjs` and `cli/app/` | A consumer that works after the original is removed and rejects a changed export |
| Skill | `skills/blood-anything/SKILL.md` and `cli/agent/` | A local install and a [graded submission](docs/skill-evaluation.md) with known expected behavior |

When changing a source language, check the wire types, scanner, driver, draft, probes, native result decoder, delivery bindings and failure modes together. A new runtime must have a working example, a negative control and a documented prerequisite. Keep unsupported syntax visible. A manual port still needs an observable contract. Never count a build error as a semantic mismatch.

## Before landing

Run broader checks for cross-cutting changes. The full native suite needs the runtimes for JavaScript, TypeScript, Python, Go, Ruby and Rust. The packed check exercises installation in an empty directory and removes Python from the JS test path.

```sh
node scripts/check_distributions.mjs
npm test
node bin/blood-anything.mjs selftest --all
node scripts/smoke_node.mjs
python3 scripts/check_skill.py
```

For the Python SDK, use a dedicated environment with Python 3.11+ and the optional language grammars.

```sh
python3 -m pip install '.[convert]' ruff
ruff check blood_anything tests examples scripts
ruff format --check blood_anything tests examples scripts
python3 scripts/verify.py
```

The isolated Homebrew harness needs Homebrew's optional `formula_test` gem group, which supplies `minitest`. Install it before running the harness on a fresh macOS development environment. Homebrew sanitizes PATH, so pass the directory containing Node 24+ and its executable npm sibling explicitly. The tools-only check validates those executables and loads the Homebrew assertion libraries before installation. CI performs this preflight on its disposable macOS runner before the native suites.

```sh
brew install-bundler-gems --add-groups=formula_test
brew ruby -- scripts/test_formula.rb --check-tools "$(dirname "$(command -v node)")"
brew ruby -- scripts/test_formula.rb /path/to/verified-blood.tar.gz /path/to/blood-anything-0.1.1-source.tar.gz "$(dirname "$(command -v node)")"
```

See [the native workflow](.github/workflows/test.yml) for the macOS and Linux matrix, isolated Homebrew test and installed wheel check. Report skipped checks, tool versions and whether the host was emulated. Include only a sanitized summary from `report` in a shared review. Keep recordings, private sample files, logs and absolute paths out of commits.

Use a scoped commit message such as `fix(rust): preserve the first error in a reservation`. Explain the failure or use case in the pull request and identify the exact tests that exercise it. Keep registry publication, repository visibility and directory listing decisions separate from merging code.
