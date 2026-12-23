![Blood’s red mascot plugs an oversized cable into a glowing patch bay.](docs/assets/signal-check.jpg)

# Blood Anything

Find functions worth porting to [Blood](https://github.com/anomalyco/blood), then check the native code against the program it replaces.

[![Node.js 24+](docs/assets/node.svg)](package.json) [![Blood 0.0.19](docs/assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Sponsor vincentkoc](docs/assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

**English** · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Русский](docs/i18n/README.ru.md)

## Install and scan your project

With **Node.js 24+** and Git, run these commands in your project:

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm installs the CLI from GitHub. `plan` reads your source without running it or changing files. No compiler, model or account needed. Look for `automatic` (a draft is available), `needs_types` (supply a signature or examples) and `manual` (bring your own implementation).

[Local install](docs/install.md#install-in-a-project) · [Homebrew](docs/install.md#install-with-homebrew) · [Agent setup](docs/agents.md) · [npx](docs/install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## What should you port first?

Profile a run you care about. For a Python benchmark in `bench.py`:

```sh
blood-anything worth-it . bench.py
```

`worth-it` runs the script and ranks functions by time spent in them and their callees. The speedup estimate assumes that time falls to zero. If a function takes 2% of the run, even a perfect port saves at most 2%. [Measure a workload](docs/rollout.md#choose-and-record) before rewriting it.

## Does the native code behave the same?

Python’s `html.escape` turns `&amp;` into `&amp;amp;`. A port that tries to preserve existing entities silently changes the result. The [Blood implementation](examples/escape/port.blood) must also preserve Unicode and respect the `quote` flag.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

We compared the compiled port with [Python’s standard library](examples/escape/escape.py) on six recorded calls, 200 fresh inputs and 200 variations. All **406** matched. [Run the comparison](docs/gate.md#freeze-properties) with Python 3.11+, [Blood 0.0.19 and Clang 16+](docs/install.md#install-a-compiler-for-the-node-cli).

A passing check covers those inputs. It never switches callers. **Run only trusted code.** Profiling, recording and verification execute code without a sandbox. Keep workspaces private.

## Where to go next

- **Your own function:** [Check supported syntax](docs/conversion.md) for Python, JavaScript, TypeScript, Ruby, Go and Rust. [Repair a failed port](docs/first-port.md) or supply your own Blood implementation.
- **An application:** [Build the shop CLI](docs/projects.md) from two functions or [compare CLI and HTTP behavior](docs/apps.md) against recorded fixtures.
- **A coding agent:** [Install the project skill](docs/install.md#add-a-skill-to-one-project) or [connect a read-only MCP client](docs/agents.md).
- **Before a switch:** [Challenge a passing result](docs/verifier.md), then [compare live calls and roll back](docs/rollout.md).

[All guides](docs/README.md) · [Command reference](docs/commands.md) · [Contributing](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) and [Mojo’s verifier retrospective](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Independent project, unaffiliated with the Blood authors.

Licensed under [MIT](LICENSE). See the [changelog](CHANGELOG.md) and [release procedure](docs/releasing.md).
