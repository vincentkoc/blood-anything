# Install Blood Anything

Use **Node.js 24+**. Install once, then run the command in your project.

```sh
npm install -g @vincentkoc/blood-anything
blood-anything plan .
```

`@vincentkoc/blood-anything` installs the current npm release. The unscoped registry name `blood-anything` belongs to a different package.

To install a specific GitHub revision, choose a tag from the [release page](https://github.com/vincentkoc/blood-anything/releases) and use `npm install -g github:vincentkoc/blood-anything#TAG` with Git installed.

`plan` reads source files without importing them. To try it without your own code, [prepare a demo](#run-without-a-checkout). For native comparisons, [set up the compiler](#install-a-compiler-for-the-node-cli) or [use Homebrew](#install-with-homebrew).

## Install from a GitHub release

When npm is behind [GitHub Releases](https://github.com/vincentkoc/blood-anything/releases), download the scoped npm archive named `vincentkoc-blood-anything-VERSION.tgz` and the matching `SHA256SUMS` from the same release. Replace `VERSION` below with the downloaded version. Compare the archive's digest with its entry in `SHA256SUMS` before installing.

```sh
shasum -a 256 ./vincentkoc-blood-anything-VERSION.tgz
```

```sh
npm install -g --ignore-scripts ./vincentkoc-blood-anything-VERSION.tgz
blood-anything --version
```

For project-local bindings, run the same install command without `-g` in your project.

## Install in a project

For a project-local CLI or the Node bindings, install locally instead. Commit the lockfile. Import the bindings from `@vincentkoc/blood-anything`.

```sh
npm install @vincentkoc/blood-anything
./node_modules/.bin/blood-anything plan .
```

Use `./node_modules/.bin/blood-anything` in place of `blood-anything` in the guides. A global CLI does not add bindings to your application.

## Use the repository examples

For commands with paths under `examples/`, get the sample files first:

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
```

Already working in a checkout? Stay at its root. For changes to the CLI itself, see [contributor setup](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md#set-up-a-checkout). To test a local archive, run `npm pack --ignore-scripts`, then pass the resulting archive to `npm install -g` to install that archive.

## Install a compiler for the Node CLI

The Node CLI accepts Blood [0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), [0.0.20](https://github.com/anomalyco/blood/releases/tag/v0.0.20), [0.0.21](https://github.com/anomalyco/blood/releases/tag/v0.0.21) or [0.0.22](https://github.com/anomalyco/blood/releases/tag/v0.0.22) on `PATH`. Use the matching `std-store` and Clang 16+. The built-in installer and Homebrew provision 0.0.19. Each gate receipt records the full banner of the compiler that ran.

Install Python 3.11+, Ruby 2.6+, Go 1.19+ or `rustc` 1.63+ only to execute those originals. For Rust, check `rustc --version` first. The compiler must support the original syntax. For example, [Rust 1.65](https://blog.rust-lang.org/2022/11/03/Rust-1.65.0/) introduced `let ... else`. If rustup reports a missing manifest, select a working toolchain with `RUSTUP_TOOLCHAIN`.

Homebrew includes Blood. Otherwise, if it’s not already available, the next commands download a verified compiler on Apple Silicon macOS or 64-bit ARM or x86 Linux and add it to the current shell. Use a new destination.

```sh
blood-anything toolchain info
blood-anything toolchain install "$HOME/.local/share/blood-0.0.19"
export PATH="$HOME/.local/share/blood-0.0.19:$PATH"
blood-anything doctor --build --language typescript
```

Only `fetch` and online `install` download the compiler. Both check the exact size and SHA-256. Installation also checks the standard library and compiler banner. It needs `tar` and leaves your shell profile untouched. Keep `std-store` beside `blood`. To reuse an archive on a machine with the same OS and architecture, transfer the file between these steps and choose a new destination.

```sh
blood-anything toolchain fetch blood-release.tgz
blood-anything toolchain install .ports/compiler --archive blood-release.tgz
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

The stable formula builds from its checksum-verified GitHub release archive with `npm ci --ignore-scripts --omit=dev`. Use `brew install --HEAD vincentkoc/blood-anything/blood-anything` only to test current `main`. It installs the Node CLI, its parsers and a private copy of Blood and the standard library. It supports Apple Silicon on macOS 15+ with the Command Line Tools, and Linux ARM64 or x86-64 with Homebrew LLVM. Only `blood-anything` goes on your path. Use `blood-anything toolchain guide list` or `blood-anything toolchain guide std` for the installed compiler’s own reference.

To exercise the formula without touching a tap or the Cellar, use a checkout with matching Blood and stable source archives and Node 24+ with npm. The harness needs Homebrew's formula test gems and an explicit Node directory because Homebrew sanitizes PATH. It verifies and extracts the stable archive, then exercises stable and HEAD in separate temporary prefixes. Both run a complete JS port.

```sh
brew install-bundler-gems --add-groups=formula_test
brew ruby -- scripts/test_formula.rb --check-tools "$(dirname "$(command -v node)")"
brew ruby -- scripts/test_formula.rb /path/to/blood-release.tgz /path/to/blood-anything-source.tar.gz "$(dirname "$(command -v node)")"
```

## Run without a checkout

For a one-off trial with Node 24+, prepare the shipping example in a new directory. This does not install a permanent command or run the original code.

```sh
npx --yes --package=@vincentkoc/blood-anything blood-anything demo study --prepare-only
```

Read `study/README.md`.

With the CLI installed, prepare the TypeScript and JavaScript project without compiling or executing the example:

```sh
blood-anything demo shop-study --example shop --prepare-only
```

Read `shop-study/README.md`. With Blood and Clang installed, build and check both libraries and the standalone command in a fresh directory:

```sh
blood-anything demo checkout --example shop
./checkout/release/app '🙂🙂🙂🙂'
```

The last command prints `0`. The TypeScript original counts eight UTF-16 code units, not four Unicode code points. [See how the two libraries become a CLI](projects.md).

| Command | What you can inspect |
| --- | --- |
| `demo shipping --language typescript` | `broken/gate.json` catches the inclusive threshold. `work/port.blood` passes 103 calls, one native test and two predicates. `fees/` contains the source library. `client/` runs independently. |
| `demo inventory --example inventory` | `source/reserve.rs` and three ports under `work/`. The reservation, availability flag and failure reason must agree on all 108 inputs. Requires `rustc`. |
| `demo shop --example shop` | Two Blood libraries and `release/app`. The command checks eight CLI cases, including the four-emoji account. The exported program needs neither Node nor Python. |

Shipping defaults to JavaScript. Choose `--language javascript`, `typescript`, `go`, `rust`, `ruby` or `python` with the corresponding source runtime. For `shop` and `inventory` the sources are fixed. All examples support `--prepare-only`, `--with-skill` and `--json`. The skill option makes a project-local copy. Generated workspaces contain inputs and paths, so keep them private. The demo never changes caller routing.

## Add a skill to one project

Browse the [blood-anything listing](https://www.skills.sh/vincentkoc/blood-anything/blood-anything). From the consumer project, install the skill from this repository. The skills command installs instructions and references. Install the CLI separately with npm or Homebrew.

Install from this repository when the directory preview shows older instructions.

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

Run `blood-anything doctor --build --language javascript` using the invocation you chose above. For JavaScript look for both `ok` rows: `source` checks three calls and `native` verifies a build, a test and two calls. Other languages marked `optional` do not block this demo.

In `doctor --json`, a required tool with an unsupported version appears in `unsupported` with the detected banner in `checks`. The command reports `UNSUPPORTED` and exits with 2. Check `missing` as well if more than one tool needs attention.

| Symptom | Next step |
| --- | --- |
| `blood-anything` not found | For a global install, check `npm prefix -g` and ensure its `bin` directory is on your `PATH` on macOS or Linux. For a local install use the [project command](#install-in-a-project). |
| Compiler or standard library missing | Keep `blood` beside `std-store`. Add the containing directory to the current shell’s `PATH` and check Clang 16+ with `clang --version`. |
| `doctor` reports `unsupported` for Blood | Put one of the listed versions first on `PATH` and rerun `doctor --build`. The native probe stays blocked until both Blood and Clang pass. |
| `source` fails for a particular language | Check that language’s [runtime and signature](first-port.md#source-languages), then run `doctor --build --language` with its name. |
| Node reports that `NO_COLOR` is ignored because `FORCE_COLOR` is set | Unset `FORCE_COLOR` and keep only `NO_COLOR=1`, or unset both. The extra stderr warning is observable output and correctly blocks strict replay checks. |
| Demo directory already exists | Choose a fresh name. A prepared directory contains instructions, not a completed build. Use the existing result for inspection rather than overwriting it. |
| A compiled function disagrees with the original | Keep its workspace and [replay the failing input](first-port.md#2-try-nearby-inputs). Reinstalling the CLI won’t fix a logic error. |

Prerelease workspaces created through symlinks that change directory depth can contain incorrect source references. Preserve the original workspace and source files, then re-record affected ports in a fresh directory. The CLI does not automatically migrate those recordings.

## Verified public channels

On 2026-12-23, anonymous consumers installed [v0.1.0](https://github.com/vincentkoc/blood-anything/releases/tag/v0.1.0) through Git npx and ran its native demo and exported client. The [public Homebrew smoke](https://github.com/vincentkoc/blood-anything/actions/runs/51267723661) verified the stable formula on Apple Silicon macOS 15. These are checks of those revisions and hosts. Scoped npm registry publication was pending at that checkpoint. The [skill listing check](skill-evaluation.md#published-listing) records its separately verified main revision.

The [v0.1.1 developer preview](https://github.com/vincentkoc/blood-anything/releases/tag/v0.1.1) assets were downloaded anonymously and matched their published checksums. A fresh anonymous Git npx installation reported version 0.1.1 and prepared the shipping demo. The [v0.1.1 public Homebrew smoke](https://github.com/vincentkoc/blood-anything/actions/runs/51300322954) verified a fresh Apple Silicon macOS 15 installation, native checks and the exported client.

The [scoped npm 0.1.1 package](https://www.npmjs.com/package/@vincentkoc/blood-anything/v/0.1.1) is published. Its registry integrity and downloaded tarball match the reviewed GitHub artifact. A fresh registry installation passed the native shipping demo. It matched all 103 original/native calls and all 103 exported-client calls, with one native test and two properties passing. The TypeScript 5.9.3 consumer also passed.

The [v0.1.4 developer preview](https://github.com/vincentkoc/blood-anything/releases/tag/v0.1.4) assets were downloaded anonymously and matched their published checksums. [Scoped npm 0.1.4](https://www.npmjs.com/package/@vincentkoc/blood-anything/v/0.1.4) was published on 2026-12-26 with an archive byte-identical to the GitHub npm archive. A fresh anonymous registry install passed 103 native and 103 client comparisons, one native test, two properties, the standalone client after source and workspace removal, and a strict TypeScript 5.9.3 consumer. The [v0.1.4 public Homebrew smoke](https://github.com/vincentkoc/blood-anything/actions/runs/51761481416) also passed on Apple Silicon macOS. The [GitHub release installation instructions](#install-from-a-github-release) remain available.

## Verify an installation

For contributors testing a checkout:

```sh
npm ci --ignore-scripts
npm test
node scripts/smoke_node.mjs
```

The smoke test packs the checkout, installs it in a new directory, invokes `npx`, removes Python from the child tool path, verifies real native tests, catches and repairs a planted boundary error and compares a separately built consumer. To exercise another installed executable, pass its absolute path as the script's only argument.
