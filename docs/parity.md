# What a Blood migration needs

An item is complete when a test exercises the user-visible behavior. A feature present in another converter is a design input. Blood has its own type system, toolchain and failure modes.

## What the reference projects taught us

| Pattern | Evidence | Blood decision |
| --- | --- | --- |
| One installable CLI | [Rust launcher](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/npm/rust-anything/bin/rust-anything.js), [Homebrew generator](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/scripts/homebrew-formula.sh) | Give npm and Homebrew the same CLI and test the installed artifact. Use local Blood to compile native ports. |
| Source adapters behind one wire contract | [Lean drivers](https://github.com/saviorand/lean-anything/blob/fef5baa2a4d212587ea894cef4fc6158e121f461/docs/new-language.md), [Rust language modules](https://github.com/erkamyaman/rust-anything/tree/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/src/lang) | Keep discovery, observation and translation separate. Reject lossy or unencodable values before a comparison. |
| Plan from source and workload evidence | [Rust decisions](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/DECISIONS.md), [next steps](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/src/analyze/next.rs) | Order dependencies, expose blockers, keep the user in control of scope. Never execute a directory just because discovery found it. |
| Stable verification obligations | [Lean gate](https://github.com/saviorand/lean-anything/blob/fef5baa2a4d212587ea894cef4fc6158e121f461/src/lean_anything/gate.py), [Lean planted faults](https://github.com/saviorand/lean-anything/blob/fef5baa2a4d212587ea894cef4fc6158e121f461/src/lean_anything/selftest.py) | Preserve the recording and user requirements. Challenge the checker with broken ports. Blood assertions and sampled predicates do not produce Lean proofs. |
| Evidence that survives inspection | [Rust confidence](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/docs/verification-confidence.md), [mutation trials](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/src/mutation.rs) | Name uncovered cases and stale files. Test whether a known bad implementation would pass. Keep mutation results separate from the actual gate. |
| Application contracts | [Rust whole-app workflow](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/skills/rust-anything/whole-app.md), [rollout](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/docs/rollout.md) | Record explicit fixtures. Compare whole program output. Keep caller routing reversible and separate from approval. |
| A skill judged by its work | [Rust skill evaluation](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/scripts/skill-eval/README.md), [Lean semantics](https://github.com/saviorand/lean-anything/blob/fef5baa2a4d212587ea894cef4fc6158e121f461/skills/lean-anything/SKILL.md) | Test an installed skill in a separate project. Inspect the resulting port and gate, including failures the agent did not anticipate. |

The [verification scenarios](verifier.md) apply the Mojo retrospective to the failure modes of this converter.

## Delivery checklist

### Install and start

- [x] Run the packed CLI through `npx` in an empty project.
- [x] [Prepare and run](install.md#run-without-a-checkout) all six shipping examples without a source checkout.
- [x] Verify Rust inventory and mixed-language shop examples from an installed package.
- [x] Run the same commands from a Homebrew formula in this repository.
- [x] Pin the same three compiler archives in the CLI and Homebrew.
- [x] Verify a local or streamed compiler archive before extraction into a new directory.
- [x] Compile, execute and check native tests from `doctor --build`.
- [x] Show the tool version and source-language prerequisites without loading a project.
- [x] Diagnose missing or incompatible native tools with an actionable fix.
- [x] Complete a JS or TS conversion, gate and library export without a Python executable.
- [x] Exercise a clean installation on macOS and Linux.
- [x] Copy the repo skill with the skills CLI and verify all its resources.
- [x] Preview a local project skill installation and preserve existing edits.
- [x] [Grade submitted ports](skill-evaluation.md) against fresh builds and task-specific cases.
- [ ] Hold the [skills.sh listing](skill-evaluation.md#distribution) for separate owner approval of public distribution.

### Select a boundary

- [x] Discover candidates without executing modules.
- [x] Separate missing types, missing parsers, hand ports and unsupported contracts.
- [x] Capture real Python, JavaScript and TypeScript calls and estimate the workload ceiling.
- [x] Detect edits to a workload dependency even when the main script is unchanged.
- [x] Compare sibling directories with explicit coverage limits and no source execution.
- [x] Generate the [command reference](commands.md) from the same metadata returned by `help --json`.
- [x] Group cyclic dependencies and order source files by their dependencies.
- [x] Inventory skipped and unresolved exports instead of counting them as converted.
- [x] Choose the next action across a project using actual workspace state.
- [x] Convert an explicit list of units, preserving partial work on failure.

### Produce Blood

- [x] Translate scalar Python, JavaScript, TypeScript, Ruby, Go and Rust examples.
- [x] Exercise Rust borrowed strings, checked integer results, match ranges and private helpers in a standalone library.
- [x] Explain unsupported syntax with source context.
- [x] Support a hand-written replacement and native tests.
- [x] Model Unicode length, borrowed strings and negative division by source.
- [x] Produce an independently checked Blood source library.
- [x] Validate compiler-generated code in a multi-package Blood consumer.
- [x] Support [Rust optional returns](rust-results.md) through observation, native checks and offline replay.
- [x] Compare Rust `Result` tags and exact payloads as part of a declared contract.
- [x] Preserve `?` propagation and fallback evaluation order across Rust helper calls.
- [x] Check exhaustive matches, conditional bindings and early returns on both paths.
- [x] Cross-check three independently compiled [stock functions](rust-results.md#keep-the-first-error) on one gate's inputs.
- [x] Reject a panic even when the function declares an error variant.

### Establish confidence

- [x] Compare recorded, fresh and nearby inputs without overlap.
- [x] Probe integer cut points, string literals and length thresholds.
- [x] Reverse and repeat original calls to detect order dependence.
- [x] Freeze sampled properties and run Blood assertions.
- [x] Bind approval to exact source, cases, tests, port and runner bytes.
- [x] Invalidate approval on failed or interrupted rechecks.
- [x] Record the runtime and local dependency fingerprints.
- [x] Preserve a baseline that detects weaker settings or removed checks.
- [x] Recheck a trusted source revision without replacing the original recording.
- [x] Replay approved probes and add disjoint cases, reporting exhausted finite domains.
- [x] Block reuse after a failed or interrupted check of the live original.
- [x] Reduce a failed input to a smaller reproducer.
- [x] Challenge the recording and the gate with altered implementations.
- [x] Check custom inputs without replacing a recording.
- [x] [Check a pinned sample](contracts.md) on a second build host without the original runtime.
- [x] Replay the exact exported client with only Node on `PATH` and refuse edited bindings or lost runner permissions.
- [x] Generate a shareable report with no call data and a CI result file.

### Integrate and maintain

- [x] Offer batch calls and standalone Node bindings.
- [x] Shadow, enable and disable wrapped Python functions.
- [x] Shadow and roll back JS callers without changing the original export.
- [x] Refuse cutover after a shadow mismatch and remember examples only on request.
- [x] Benchmark prebuilt drivers on identical serial batches, discarding any mismatched run.
- [x] Compare a sequence of batch sizes and withhold crossover claims for inconsistent wins.
- [x] Inspect CLI and HTTP results offline without publishing input or output bytes.
- [x] Detect changes in the live application's response and block stale exports.
- [x] Verify CLI exit codes and both output streams.
- [x] Compare HTTP status, selected headers and body bytes on loopback.
- [x] Replay a native app with the original offline.
- [x] Rehearse a complete small application migration from source to independent distribution.
- [x] Expose a [bounded project summary](agents.md) for agents without running arbitrary code.
- [x] Exercise the read-only MCP tools with a real client across two negotiated protocol versions.
- [x] Preserve the distinction between a working sample, a port and a deployed application.
