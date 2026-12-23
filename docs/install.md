# Install Blood Anything

Node 24 or later runs the CLI. The six source grammars ship as WebAssembly. Planning and editing workspaces need no compiler. Verification needs [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) with its matching `std-store` and Clang 16 or later. Put the release directory on `PATH` so the compiler can find its standard library. Install Python 3.11+, Ruby 2.6+, Go 1.19+ or `rustc` 1.63+ only to execute those originals.

## Run with npx

The package is private. With Git access to this repository, use the explicit source.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#main blood-anything doctor
```

Replace `main` with a reviewed commit ID to pin a build. For repeated use in a project, install from the same Git URL and commit the lockfile.

```sh
npm install --save-dev --ignore-scripts 'git+https://github.com/vincentkoc/blood-anything.git#main'
npx --no-install blood-anything plan . --json
```

From a checkout, build a local archive for use in another project.

```sh
npm pack --ignore-scripts
npx --yes --package=./blood-anything-0.1.0.tgz blood-anything --help
```

The unqualified registry name is not a distribution channel. No registry login or package publication is needed.

## Install with Homebrew

This repository doubles as its own tap. With Git access to the private source, use the explicit URL once.

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --HEAD vincentkoc/blood-anything/blood-anything
brew test vincentkoc/blood-anything/blood-anything
blood-anything doctor
```

The HEAD formula builds from `main` with `npm ci --ignore-scripts --omit=dev`. It installs the Node CLI and its parsers. Install the matching Blood toolchain separately. To test changes without touching a tap or the Cellar, run `brew ruby scripts/test_formula.rb "$(command -v blood)"` from the checkout. This invokes the formula's install and test methods in a temporary prefix, then checks a complete JS port.

## Add a skill to one project

```sh
blood-anything setup --dry-run
blood-anything setup
```

This copies [the repository skill](../skills/blood-anything/SKILL.md) into `.agents/skills/blood-anything`. Add `--agent claude` for `.claude/skills`. It refuses an occupied target or a link in the skill path. Inspect and reconcile local edits before upgrading. This works offline with the installed CLI.

For the skills CLI, use a checkout the account can read.

```sh
npx skills@1.12.2 add /path/to/blood-anything --skill blood-anything --agent codex --copy
```

Keep the skill here with its references. A private install does not create a public skills.sh listing. Public distribution requires a separate owner decision.

## Python SDK

The Python implementation remains available for Python applications, profiling and existing workspaces. Use a dedicated virtual environment and run `python3 -m pip install '.[convert]'` from the checkout. Invoke `python3 -m blood_anything` explicitly when both CLIs are installed. `blood-anything --version` identifies the Node package. Use one frontend for the lifetime of each workspace. A shared wire format allows standalone exports from either implementation, while their gate receipts and probe sequences differ.

## Verify an installation

```sh
npm ci --ignore-scripts
npm test
node scripts/smoke_node.mjs
```

The smoke test packs the checkout, installs it in a new directory, invokes `npx`, removes Python from the child tool path, verifies real native tests, catches and repairs a planted boundary error and compares a separately built consumer. To exercise another installed executable, pass its absolute path as the script's only argument.
