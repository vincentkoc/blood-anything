# Install Blood Anything

Node 24+ runs the CLI. The six WebAssembly grammars work offline. Planning and editing need no compiler. Verification uses [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), its matching `std-store` and Clang 16+. Install Python 3.11+, Ruby 2.6+, Go 1.19+ or `rustc` 1.63+ only to execute those originals. For Rust, check `rustc --version` first. The compiler must support the original syntax. For example, [Rust 1.65](https://blog.rust-lang.org/2022/11/03/Rust-1.65.0/) introduced `let ... else`. If rustup reports a missing manifest, select a working toolchain with `RUSTUP_TOOLCHAIN`.

## Choose how to run it

- **From source:** follow the [checkout quickstart](../README.md#try-it-from-a-checkout). In guide examples, replace `blood-anything` with `node bin/blood-anything.mjs` from the repository root. No global install is needed.
- **One trial:** [prepare a demo with npx](#run-without-a-checkout). A one-off `npx` invocation does not add a permanent command to your shell.
- **Daily use:** [install with Homebrew](#install-with-homebrew) for a command on your path, or [install in a project](#run-with-npx) and use `npx --no-install blood-anything` there.

## Run with npx

Install from the explicit Git source. These commands do not depend on a registry release.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything --help
```

Replace `v0.1.0` with a reviewed commit ID to pin a build. For repeated use in a project, install from the same Git URL and commit the lockfile.

```sh
npm install --save-dev --ignore-scripts 'git+https://github.com/vincentkoc/blood-anything.git#v0.1.0'
npx --no-install blood-anything plan . --json
```

From a checkout, build a local archive for use in another project.

```sh
npm pack --ignore-scripts
npx --yes --package=./vincentkoc-blood-anything-0.1.0.tgz blood-anything --help
```

The npm package identity is `@vincentkoc/blood-anything`, and its executable remains `blood-anything`. Registry publication is pending. Use the Git or local archive commands above. The unscoped registry name belongs to another package. Installed JavaScript consumers import from `@vincentkoc/blood-anything`.

## Install a compiler for the Node CLI

Homebrew includes a private copy. For npm, npx or a source checkout, use an existing Blood 0.0.19 installation or provision a new directory. On Apple Silicon macOS and on 64-bit ARM or x86 Linux, the CLI can install the upstream archive. Run the following in a project with the npm package installed.

```sh
npx --no-install blood-anything toolchain info
npx --no-install blood-anything toolchain install "$HOME/.local/share/blood-0.0.19"
export PATH="$HOME/.local/share/blood-0.0.19:$PATH"
npx --no-install blood-anything doctor --build --language typescript
```

Only `fetch` and online `install` download the compiler. Both check the exact size and SHA-256. Installation also checks the standard library and compiler banner. It needs `tar` and leaves your shell profile untouched. Keep `std-store` beside `blood`. To reuse an archive on a machine with the same OS and architecture, transfer the file between these steps and choose a new destination.

```sh
npx --no-install blood-anything toolchain fetch blood-release.tgz
npx --no-install blood-anything toolchain install .ports/compiler --archive blood-release.tgz
export PATH="$PWD/.ports/compiler:$PATH"
```

`doctor --build` compiles a native program, runs one uncached test and compares two answers. With `--language` it also sends three calls through the actual driver on an isolated copy of the packaged pricing function. A tool that only reports a version cannot pass this probe. Select `--language rust` to require a working Rust compiler, or choose `python`, `go`, `ruby`, `javascript` or `typescript`. On Linux x86-64, both frontends default to `BLOOD_CPU=generic` to avoid a test linker error with Blood 0.0.19. An explicit nonempty `BLOOD_CPU` takes precedence. Keep the same setting for verification and delivery.

## Install with Homebrew

This repository doubles as its own tap. Use the explicit URL once.

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --formula vincentkoc/blood-anything/blood-anything
brew test vincentkoc/blood-anything/blood-anything
blood-anything doctor --build --language typescript
```

The stable formula builds version 0.1.0 from its checksum-verified GitHub release archive with `npm ci --ignore-scripts --omit=dev`. Use `brew install --HEAD vincentkoc/blood-anything/blood-anything` only to test current `main`. It installs the Node CLI, its parsers and a private copy of Blood and the standard library. It supports Apple Silicon on macOS 15+ with the Command Line Tools, and Linux ARM64 or x86-64 with Homebrew LLVM. Only `blood-anything` goes on your path. Use `blood-anything toolchain guide list` or `blood-anything toolchain guide std` for the installed compiler’s own reference.

To exercise the formula without touching a tap or the Cellar, use a checkout with matching Blood and stable source archives and Node 24+ with npm. The harness needs Homebrew's formula test gems and an explicit Node directory because Homebrew sanitizes PATH. It verifies and extracts the stable archive, then exercises stable and HEAD in separate temporary prefixes. Both run a complete JS port.

```sh
brew install-bundler-gems --add-groups=formula_test
brew ruby -- scripts/test_formula.rb --check-tools "$(dirname "$(command -v node)")"
brew ruby -- scripts/test_formula.rb /path/to/blood-release.tgz /path/to/blood-anything-0.1.0-source.tar.gz "$(dirname "$(command -v node)")"
```

## Run without a checkout

From an empty directory, copy the shipping example and instructions with Node alone. Only the CLI runs during preparation.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo study --prepare-only
```

Inspect `study/README.md`. Once Blood and Clang are available, run the full demonstration in a new directory.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo first-port
node first-port/check.mjs
```

The Homebrew equivalent is `blood-anything demo first-port`. In a local npm project use `npx --no-install blood-anything demo first-port`. Keep each result in a new directory.

| Command | What you can inspect |
| --- | --- |
| `demo shipping --language typescript` | `broken/gate.json` catches the inclusive threshold. `work/port.blood` passes 103 calls, one native test and two predicates. `fees/` contains the source library. `client/` runs independently. |
| `demo inventory --example inventory` | `source/reserve.rs` and three ports under `work/`. The reservation, availability flag and failure reason must agree on all 108 inputs. Requires `rustc`. |
| `demo shop --example shop` | Two Blood libraries and `release/app`. The command checks eight CLI cases, including the four-emoji account. The exported program needs neither Node nor Python. |

Shipping defaults to JavaScript. Choose `--language javascript`, `typescript`, `go`, `rust`, `ruby` or `python` with the corresponding source runtime. For `shop` and `inventory` the sources are fixed. All examples support `--prepare-only`, `--with-skill` and `--json`. The skill option makes a project-local copy. Generated workspaces contain inputs and paths, so keep them private. The demo never changes caller routing.

## Add a skill to one project

From the consumer project, install the skill from this repository. The skills command installs instructions and references. Install the CLI separately with npx or Homebrew.

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

To copy the bundled skill offline with an installed CLI, use the following commands.

```sh
blood-anything setup --dry-run
blood-anything setup
```

This copies [the repository skill](../skills/blood-anything/SKILL.md) into `.agents/skills/blood-anything`. Add `--agent claude` for `.claude/skills`. It refuses an occupied target or a link in the skill path. Inspect and reconcile local edits before upgrading. This works offline with the installed CLI.

For a pinned local skills CLI installation with telemetry disabled, use a checkout.

```sh
DISABLE_TELEMETRY=1 npx skills@1.12.2 add /path/to/blood-anything --skill blood-anything --agent codex --copy
```

Prefer `setup` to work offline. The skills CLI example opts out of [installation telemetry](https://www.skills.sh/docs/cli). Keep the skill here with its references. See the [distribution checklist](skill-evaluation.md#distribution) for validation and directory discovery.

## Python SDK

The Python implementation remains available for Python applications, profiling and existing workspaces. Use a dedicated virtual environment and run `python3 -m pip install '.[convert]'` from the checkout. Invoke `python3 -m blood_anything` explicitly when both CLIs are installed. `blood-anything --version` identifies the Node package. Use one frontend for the lifetime of each workspace. A shared wire format allows standalone exports from either implementation, while their gate receipts and probe sequences differ.

## Check your setup

Run `blood-anything doctor --build --language javascript` using the invocation you chose above. For the shipping demo look for both `ok` rows: `source` checks three calls and `native` verifies a build, a test and two calls. Other languages marked `optional` do not block this demo.

| Symptom | Next step |
| --- | --- |
| `blood-anything` not found after npx | Repeat the [full npx command](#run-without-a-checkout) or use the local project invocation above. |
| Compiler or standard library missing | Keep `blood` beside `std-store`. Add the containing directory to the current shell’s `PATH` and check Clang 16+ with `clang --version`. |
| `source` fails for a particular language | Check that language’s [runtime and signature](first-port.md#source-languages), then run `doctor --build --language` with its name. |
| Node reports that `NO_COLOR` is ignored because `FORCE_COLOR` is set | Unset `FORCE_COLOR` and keep only `NO_COLOR=1`, or unset both. The extra stderr warning is observable output and correctly blocks strict replay checks. |
| Demo directory already exists | Choose a fresh name. A prepared directory contains instructions, not a completed build. Use the existing result for inspection rather than overwriting it. |
| A compiled function disagrees with the original | Keep its workspace and [replay the failing input](first-port.md#2-try-nearby-inputs). Reinstalling the CLI won’t fix a logic error. |

Prerelease workspaces created through symlinks that change directory depth can contain incorrect source references. Preserve the original workspace and source files, then re-record affected ports in a fresh directory. The CLI does not automatically migrate those recordings.

## Verify an installation

For contributors testing a checkout:

```sh
npm ci --ignore-scripts
npm test
node scripts/smoke_node.mjs
```

The smoke test packs the checkout, installs it in a new directory, invokes `npx`, removes Python from the child tool path, verifies real native tests, catches and repairs a planted boundary error and compares a separately built consumer. To exercise another installed executable, pass its absolute path as the script's only argument.
