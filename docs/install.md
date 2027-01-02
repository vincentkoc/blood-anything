# Install Blood Anything

Use **Node.js 24+**. Install once, then run the command in your project.

```sh
npm install -g @vincentkoc/blood-anything
blood-anything plan .
```

`@vincentkoc/blood-anything` installs the current npm release. The unscoped registry name `blood-anything` belongs to a different package.

To install a specific GitHub revision, choose a tag from the [release page](https://github.com/vincentkoc/blood-anything/releases) and use `npm install -g github:vincentkoc/blood-anything#TAG` with Git installed.

`plan` reads source files without importing them. For native comparisons, [set up the compiler](#install-a-compiler-for-the-node-cli) or [use Homebrew](#install-with-homebrew).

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

## Check or update an npm installation

`blood-anything update --check` queries the official npm registry and reports its latest published version. This uses the network, may write npm cache files, and does not identify which installer owns the running CLI.

For a global npm installation on macOS or Linux, specify the absolute prefix of the running CLI.

```sh
blood-anything update --manager npm --prefix /absolute/npm/prefix
```

The updater refuses indirect command links, development links and commands outside the selected prefix. It installs the newer stable release in a temporary prefix with lifecycle scripts disabled and runs `update --check --json` there. If the release lacks the command or the check fails, the current installation stays in place. This includes the published 0.3.0 release, which predates `update`.

### Recover an interrupted update

Run the usual `blood-anything` command from the same prefix with the account that started the update. For a shared installation, ask that administrator to run it if you get a permission error. The recovery directory is private to the updater. Recovery runs on demand, without a background service.

- **During preparation**, the installed package remains available. If its npm worker is still running, let it finish. Retry the explicit npm update to reclaim the abandoned lock.
- **During the switch**, the public command temporarily points to a recovery launcher. If the updater stops before confirming the new version, the next invocation restores the previous package and runs your command. This also works if the package directory was missing when the updater stopped.
- **After verification and restoration of the command link**, the new version stays active. The next explicit update clears any remaining transaction state.

The updater flushes package files, recovery metadata and directory changes to disk before reporting success. On Linux and macOS it uses a boot identifier when available to distinguish a reused process ID after a restart. On macOS, a device number can change after a reboot. The updater checks the volume UUID and file identities before recovering across that change. Recovery assumes a local filesystem that preserves atomic renames across a crash, including moves between directories, and storage that honors flushes. It cannot repair lost or corrupt media.

If the updater is still running, wait for it to finish. A live owner, an unknown lock or an unexpected package or command path can prevent automatic recovery. Keep the lock directory and its `previous` backup intact in that case. Avoid running another installer against the same prefix.

For Homebrew, use `brew upgrade vincentkoc/blood-anything/blood-anything`. For a project-local installation, use its project package manager and lockfile. For a Git or downloaded archive installation, select and verify the intended release and reinstall using the original method.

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

The Node CLI accepts Blood [0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), [0.0.20](https://github.com/anomalyco/blood/releases/tag/v0.0.20), [0.0.21](https://github.com/anomalyco/blood/releases/tag/v0.0.21), [0.0.22](https://github.com/anomalyco/blood/releases/tag/v0.0.22), [0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25), [0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26) or [0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) on `PATH`. Use the matching `std-store` and Clang 16+. The built-in installer provisions 0.0.28 by default. The stable Homebrew formula still provisions 0.0.19. Each gate receipt records the full banner of the compiler that ran.

Install Python 3.11+, Ruby 2.6+, Go 1.19+ or `rustc` 1.63+ only to execute those originals. For Rust, check `rustc --version` first. The compiler must support the original syntax. For example, [Rust 1.65](https://blog.rust-lang.org/2022/11/03/Rust-1.65.0/) introduced `let ... else`. If rustup reports a missing manifest, select a working toolchain with `RUSTUP_TOOLCHAIN`.

Homebrew includes Blood. Otherwise, if it’s not already available, the next commands download a verified compiler on Apple Silicon macOS or 64-bit ARM or x86 Linux and add it to the current shell. Use a new destination.

```sh
blood-anything toolchain info
blood-anything toolchain install "$HOME/.local/share/blood-0.0.28"
export PATH="$HOME/.local/share/blood-0.0.28:$PATH"
blood-anything doctor --build --language typescript
```

Only `fetch` and online `install` download the compiler. Both check the exact size and SHA-256. Installation also checks the standard library and compiler banner. It needs `tar` and leaves your shell profile untouched. Keep `std-store` beside `blood`. To reuse an archive on a machine with the same OS and architecture, transfer the file between these steps and choose a new destination.

```sh
blood-anything toolchain fetch blood-release.tgz
blood-anything toolchain install .ports/compiler --archive blood-release.tgz
export PATH="$PWD/.ports/compiler:$PATH"
```

`doctor --build` compiles a native program, runs one uncached test and compares two answers. With `--language` it also sends three calls through the actual driver on an isolated copy of the packaged pricing function. A tool that only reports a version cannot pass this probe. Select `--language rust` to require a working Rust compiler, or choose `python`, `go`, `ruby`, `c`, `bash`, `javascript` or `typescript`. On Linux x86-64, both frontends default to `BLOOD_CPU=generic` to avoid a test linker error with Blood 0.0.19. An explicit nonempty `BLOOD_CPU` takes precedence. Keep the same setting for verification and delivery.

Blood Anything builds generated code in temporary workspaces. These builds ignore the shell’s `BLOOD_DB` so they cannot rebind the compiler store for your own project.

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

## Add a skill to one project

Browse the [blood-anything listing](https://www.skills.sh/vincentkoc/blood-anything/blood-anything). From the consumer project, install the skill from this repository. The skills command installs instructions and references. Install the CLI separately with npm or Homebrew.

Install from this repository when the directory preview shows older instructions.

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

For a pinned local skills CLI installation with telemetry disabled, use a checkout.

```sh
DISABLE_TELEMETRY=1 npx skills@1.12.2 add /path/to/blood-anything --skill blood-anything --agent codex --copy
```

The skills CLI example opts out of [installation telemetry](https://www.skills.sh/docs/cli). Keep the skill here with its references. See the [distribution checklist](skill-evaluation.md#distribution) for validation and directory discovery.

## Python sources

Use Python 3.11+ to run the original code. The Node CLI includes the parser and the driver. Check both in your installation with `blood-anything doctor --build --language python`.

Version 0.2.0 removed the Python SDK. Keep existing Python workspaces with the version that created them. To compare the original again, use a new workspace and follow the [Python example](first-port.md).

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

The smoke test installs the npm archive in a fresh project and copies its examples out of `node_modules`. It runs `npx`, compares 103 calls without Python on the tool path, catches a planted boundary error and checks a separate consumer. Both the composed and converted shop apps must match eight cases. The converted binary then runs without the shop source or tools on `PATH`.

To test another executable, pass its absolute path. Add the installation root containing `examples/` as a second argument to test the examples it shipped. With just the executable, the script uses the checkout's examples.

To retain the previous pinned compiler, add `--compiler-version 0.0.19` to `toolchain info`, `fetch`, or `install`. The `toolchain guide` command reads the compiler on PATH.
