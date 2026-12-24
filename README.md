# Blood Anything

**Port your code to [Blood](https://blood-lang.org/), one function at a time.**

Blood Anything translates supported functions from **Python, JavaScript, TypeScript, Ruby, Go and Rust** into editable `.blood` files. It compiles the port and runs both versions on the same inputs. If they disagree, you see the input and both results before you change a caller.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) is a pre-alpha systems language with Rust-like syntax. It checks ownership at compile time and builds native binaries without a garbage collector.

![Blood’s red mascot plugs an oversized cable into a glowing patch bay.](docs/assets/signal-check.jpg)

[![Node.js 24+](docs/assets/node.svg)](package.json) [![Blood 0.0.19](docs/assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Sponsor vincentkoc](docs/assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

**English** · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Русский](docs/i18n/README.ru.md)

## Why port to Blood?

Say you want to ship a TypeScript command to someone who does not have Node. The [shop example](docs/projects.md) combines ported JavaScript and TypeScript functions with a Blood entry point. The standalone command matches the original on all eight test cases.

Blood also targets WebAssembly. This CLI checks native builds only. If speed matters, [measure a real workload](docs/rollout.md#choose-and-record) before choosing a function to port.

## Install and scan your project

With **Node.js 24+**, run these commands in your project.

```sh
npm install -g @vincentkoc/blood-anything
blood-anything plan .
```

`plan` reads source without running it or changing files. Planning needs no compiler, model or account. Look for `automatic` (a draft is available), `needs_types` (supply a signature or examples) and `manual` (write the port).

If the npm release is behind GitHub, [install the verified release archive](docs/install.md#install-from-a-github-release).

[Local install](docs/install.md#install-in-a-project) · [Homebrew](docs/install.md#install-with-homebrew) · [Agent setup](docs/agents.md) · [npx](docs/install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## From JavaScript to Blood

Shipping is free for members or orders of at least \$50. Amounts use integer cents. Here is the [JavaScript source](examples/pricing.mjs).

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

The released CLI generates this Blood function. `a0` is the subtotal and `a1` is membership.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

With [Blood 0.0.19 and Clang 16+](docs/install.md#install-a-compiler-for-the-node-cli), run the installed demo in a fresh directory.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

The demo first tries a [broken port](examples/wrong.blood) with `>` instead of `>=`. Its three initial examples pass. At `[5000, false]`, the original returns `0` but the broken port returns `795`. A nonmember ordering exactly \$50 would incorrectly pay \$7.95 for shipping.

The generated port matched **all 103 calls** and passed **one native test and two sampled properties**. Read `shipping/work/port.blood` and its gate results. The exported client prints `Shipping boundary verified.`

**Run only trusted code.** Profiling, recording and verification execute code without a sandbox. Keep workspaces private. A passing check covers its sampled inputs. It does not prove correctness or switch callers.

To start a second port, reuse the demo source and cases in a new workspace.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

Replace the source file, function name and cases with your own. Check the [supported boundaries](docs/conversion.md) first. [Bring your own function](docs/first-port.md#bring-your-own-function) or use a manual bridge when the CLI cannot generate a draft.

A hand-written port works too. Our [Blood version of Python’s `html.escape`](examples/escape/port.blood) matched **406 calls** against the standard library. That includes Unicode, quote handling and escaping `&amp;` again. [Run the comparison](docs/gate.md#freeze-properties) with Python 3.11+ and the native toolchain.

## What should you port first?

Profile a run you care about. Use a Python benchmark in `bench.py`.

```sh
blood-anything worth-it . bench.py
```

`worth-it` executes the script and ranks functions by time spent in them and their callees. Its speedup estimate assumes that time falls to zero. If a function takes 2% of the run, even a perfect port saves at most 2%. [Measure a workload](docs/rollout.md#choose-and-record) before rewriting it.

## Where to go next

- **Your own function** [Check supported syntax](docs/conversion.md), [repair a failed port](docs/first-port.md) or supply your own Blood implementation.
- **An application** [Build the shop CLI](docs/projects.md) or [compare CLI and HTTP behavior](docs/apps.md) against recorded fixtures.
- **A coding agent** [Install the project skill](docs/install.md#add-a-skill-to-one-project) or [connect a read-only MCP client](docs/agents.md).
- **Before a switch** [Challenge a passing result](docs/verifier.md), then [compare live calls and roll back](docs/rollout.md).

[All guides](docs/README.md) · [Command reference](docs/commands.md) · [Contributing](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) and [Mojo’s verifier retrospective](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Independent project, unaffiliated with the Blood authors.

Licensed under [MIT](LICENSE). See the [changelog](CHANGELOG.md) and [release procedure](docs/releasing.md).
