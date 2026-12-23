# Blood Anything guides

[Install the CLI and scan your code](../README.md#install-and-scan-your-project). Start with `blood-anything plan .` to see which functions have a draft. Then [profile a real workload](rollout.md#choose-and-record) to decide whether a port would make a noticeable difference.

**Work with trusted code and synthetic data.** Planning reads source files. Recording executes the original, and verification builds and runs native code. There is no sandbox, model API or telemetry. Keep workspaces and samples private.

## Choose a starting point

| I want to… | Start here |
| --- | --- |
| Inspect a demo without installing a compiler | [Prepare the files](install.md#run-without-a-checkout) with Node 24+ |
| Install the CLI or fix a missing tool | [Install](install.md) with npm or Homebrew, then [check the toolchain](install.md#check-your-setup) |
| Find a function the converter understands | [Plan a conversion](conversion.md) and [check the language requirements](first-port.md#source-languages) |
| Compare with a standard library | [Check a Blood implementation of Python’s `html.escape`](gate.md#freeze-properties) against 406 calls |
| Write or repair a port myself | [Replay a failing case](first-port.md), change the candidate and rerun the check |
| Preserve Rust errors and missing values | [Port `Option` and `Result`](rust-results.md) and verify which error wins |
| Ask an agent to help | [Set up the skill or MCP](agents.md) and [evaluate the result](skill-evaluation.md) |
| Move a whole command | [Build the shop](projects.md) from two libraries, then [compare CLI or HTTP fixtures](apps.md) |

## Read a result

A **recording** stores the original answers for known calls. `diff` checks those calls. A **gate** also compares fresh inputs and variants of known calls, runs any supplied native tests and checks any frozen properties. A passing gate applies to one build and the sample it checked.

- **The numbers disagree.** [Repair the port](gate.md#repair-a-failure). Keep the original answers and retry with the failing seed before trying a new one.
- **Everything matches.** [Challenge the result](verifier.md) with independent inputs. Check the reported integer domain before relying on a restricted pass.
- **The original runtime is unavailable in CI.** [Replay a private sample](contracts.md) in a second job. A successful replay does not approve a new export.
- **You need a library or a running service.** [Measure and roll out](rollout.md) the approved build. Switching a wrapped caller is explicit and reversible. [App checks](apps.md) cover only the observations you record.

## Reference

Use the [command reference](commands.md) or `blood-anything help --json`. For offline reading, run `blood-anything guide`. Exit `0` means success, `1` indicates a mismatch, a native trap during the gate comparison, or a blocked portfolio, and `2` indicates an invalid command, failed tool or unusable recording. The `mcp` command reserves standard output for its protocol.

See the [migration checklist](parity.md), [verifier regression map](verifier.md#regression-map-for-the-16-lessons) and [contributor guide](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md) for coverage, remaining work and test commands.
