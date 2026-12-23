![Blood’s red mascot points to a taller pulse on one of two otherwise matching monitors.](docs/assets/signal-check.jpg)

# Blood Anything

Port a function to [Blood](https://github.com/anomalyco/blood) and check the compiled result against the original before you switch callers.

[![Node.js 24+](docs/assets/node.svg)](package.json) [![Blood 0.0.19](docs/assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Sponsor vincentkoc](docs/assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

**English** · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Русский](docs/i18n/README.ru.md)

**Would you charge $7.95 for shipping on a $50 order?** The [original](examples/pricing.mjs) ships orders of $50 or more for free. A [port with one missing `=`](examples/wrong.blood) compiles and passes all three recorded examples. None of them tests exactly $50.

Blood Anything runs both versions on new inputs, including amounts close to the examples. Here’s what the demo finds:

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` is the subtotal in cents. `false` means the customer isn’t a member. The mistake costs a nonmember $7.95 at exactly the free shipping threshold.

## Install without a checkout

Use npx for a trial or Homebrew for a command on your path. The skills command adds instructions to the current project and needs a separate CLI installation.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo study --prepare-only
```

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --formula vincentkoc/blood-anything/blood-anything
```

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

The intended npm package is `@vincentkoc/blood-anything`. Registry publication is pending. See [installation](docs/install.md) for compiler setup and offline options.

## Try it from a checkout

With **Node.js 24+** and Git, download the dependencies and prepare the example. This step needs no compiler and runs no sample code.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

Open `.ports/study/README.md` to inspect the commands. To run them as a demo, install **Clang 16+** and use the same shell. The first two lines download [Blood 0.0.19](docs/install.md#install-a-compiler-for-the-node-cli) and add it to this shell’s path. Skip both if you already have that version and its standard library.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

The last command calls the exported client and prints `Shipping boundary verified.` Use a new directory for each demo. Prefer [npx](docs/install.md#run-without-a-checkout) or [Homebrew](docs/install.md#install-with-homebrew)? Both can run the example without a checkout.

## Run a port

**Only run code you trust.** The CLI executes source modules, builds, tests and native binaries without a sandbox. Keep workspaces private: they contain paths, inputs and answers.

From the same checkout, convert the shipping function directly and call it with the [three original cases](examples/cases.json):

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

Expect `103/103` matches and `results [795,0,0]`. Review `.ports/shipping/port.blood` and the verdict in `.ports/shipping/gate.json`. A pass covers the sampled inputs, not every possible call. It never switches your callers.

## Where to go next

- **Your own function:** [Check supported syntax](docs/conversion.md) for Python, JavaScript, TypeScript, Ruby, Go and Rust. [Repair a failed port](docs/first-port.md) or supply your own Blood implementation.
- **An application:** [Build the shop CLI](docs/projects.md) from two functions or [compare CLI and HTTP behavior](docs/apps.md) against recorded fixtures.
- **A coding agent:** [Install the project skill](docs/install.md#add-a-skill-to-one-project) or [connect a read-only MCP client](docs/agents.md).
- **Before a switch:** [Challenge a passing result](docs/verifier.md), then [compare live calls and roll back](docs/rollout.md).

[All guides](docs/README.md) · [Command reference](docs/commands.md) · [Contributing](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspired by [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) and [Mojo’s verifier retrospective](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Independent project, unaffiliated with the Blood authors.

Licensed under [MIT](LICENSE). See the [changelog](CHANGELOG.md) and [release procedure](docs/releasing.md).
