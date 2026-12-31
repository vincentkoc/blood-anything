# Changelog

## Unreleased

- Record and convert Go functions that take or return `[]int`, `[]string` and `[]bool`. (#114)
- Discover Go functions in files that use `new` with an expression, as supported by Go 1.26. (#113)

## 0.3.0 — 2026-12-28

- **Automatic `f64` and `Vec<T>` translation:** lower float literals (rejecting `-0`, `NaN`, `Infinity`), float arithmetic/comparisons/compound assignments/`abs`/`min`/`max`, `Vec<i64|str|bool>` literals, indexing, `.len()`, `.push`/`.append`, `for x in xs` loops, dynamic integer division (preserving zero-divisor traps), self-recursive typed helpers, and `continue` in C-style `for` loops. (#96)
- **`Map<str, T>` wire types end to end:** add `Map<str, i64|str|bool|f64>` contracts, aliases (`dict[...]`, `map[string]...`, `Record<string, ...>`), depth-aware `--types` parsing, strict prototype/proxy/getter/NUL/`-0` validation, fresh/nearby probes, pre-JSON observer checks, `readRows` float support, and native Blood round-trips + persistent `--serve` sessions. (#94, #98)
- **Bash-to-Blood automatic translation:** add `cli/bash/translate.mjs` and wire it into `cli/translate.mjs` for pure scalar Bash functions (positional args, `local`, `if/elif/else`, `[`/`[[`, `$(( ... ))`, `${#var}`, `echo`/`printf '%s'`, `return 0/1`, `while` loops), keeping piped/impure functions `manual`. (#95, #98)
- **Wider `app convert` + HTTP/native CLI converters:**
  - JS/TS and Python `app convert` now support env vars (`Env.var` for `??`/Python, `Env.var_non_empty` for JS `||`), UTF-8 file I/O (`std.sys.Fs.read_text`/`std.sys.write_text`), dynamic stderr (`std.sys.Stdio.write_err_bytes` without `Libc`), and exact `needs`/`fails` tracking. (#93)
  - Add `app convert-http` (`cli/app/convert-http.mjs`) for JS/TS/Python HTTP servers and route `.go`/`.rs`/`.c` CLI apps through `convertNativeCli()` (`cli/app/convert-native.mjs`). (#97, #98)
- **Oracle-guided repair loop:** add `blood-anything repair DIR --cmd COMMAND [--max-rounds N] [--seed N] [--count N]` to feed structured gate diagnostics (`BLOOD_REPAIR_PACKET`, `BLOOD_REPAIR_PORT`) to any repair agent/script until parity passes. (#99)
- **Distribution & docs fixes:** require `examples/shop/entry.mjs` and `examples/shop/commands.json` in `check_distributions.mjs`, verify installed shop examples via `app convert` in `smoke_node.mjs`, and remove stale Python SDK setup instructions from docs and skill. (#91, #92; closes #89, #90)

## 0.2.1 — 2026-12-27

- Accept Blood `0.0.25` on `PATH` across `convert`, `app convert`, and `doctor --build` (prereleases and unlisted versions remain rejected). The installer and Homebrew still ship `0.0.19`. (#80, closes #81)
- Emit idiomatic `s.push(value)` for `str +=` and native `+=`/`-=`/`*=` for integer compound assignments and updates in `cli/translate-loops.mjs` and `cli/scalars.mjs`, removing per-iteration `Vec` allocations and clones. (#82)
- Linearize `--serve` newline buffering in `blood_anything/drivers/runner.blood.in` (clearing capacity in place when chunks end on `\n`, dropping redundant suffixes) and emit two-write stdout for string `console.log`/`print` in `cli/app/convert-entry.mjs`. (#83)
- Reject bare `dbg(...)` calls in pure ports (`cli/native.mjs`) because Blood `dbg` writes to stderr without requiring `Stdio` and passes `blood check` and `blood lint`. (#84)
- Sync `skills/blood-anything/SKILL.md` and `skills/blood-anything/references/semantics.md` with modern Blood idioms/pitfalls and all eight supported languages (including C and Bash). (#85)
- Fix `scripts/smoke_node.mjs` to import `renameSync` and assert `confidence.gate.matched` and `confidence.checked.recorded`. (#80)

## 0.2.0 — 2026-12-27

- **Breaking:** Removed ceremony CLI commands (`demo`, `go`, `canary`, `selftest`, `setup`, `projects`, `next`, `exercise`, `guide`, `summary`, `inspect`, `coverage`, `verifier`) and the duplicated Python SDK (`blood_anything/*.py`, `pyproject.toml`, `scripts/verify.py`, `scripts/smoke.py`). Retained `blood_anything/drivers/*`, `blood_anything/binding.mjs`, and MCP `blood_summary`/`blood_inspect`.
- Added `blood-anything app convert ENTRY NEW_DIR [--name NAME] [--cases MANIFEST]` to translate multi-file JS/TS and Python CLI apps (including `argv`, `stdin`, `stderr`, exit codes, loops, mutable locals, and cross-file dependencies) directly into compiled Blood workspaces.
- Widened `cli/translate.mjs` with mutable locals, parameter mutation copies, compound assignments (`+=`, `-=`, `*=`, `++`, `--`), `str +=`, `while` loops, `for` range loops, `break`/`continue`, unannotated JS/Ruby/Python local helpers, and `resolveExternal` for cross-file calls.
- Widened `cli/contract.mjs`, `cli/outcomes.mjs`, `cli/probes.mjs`, `cli/workspace.mjs`, `cli/observe.mjs`, and `blood_anything/binding.mjs` with explicit `f64`, `Vec<i64>`, `Vec<str>`, and `Vec<bool>` wire types (keeping untyped floats/arrays and `NaN`/`Infinity`/`-0` rejected).
- Added stat-fingerprint SHA-256 caching and persistent `--serve` worker mode (`openSession()`) to `blood_anything/binding.mjs` and `blood_anything/drivers/runner.blood.in`.
- Recognized `.cjs` and `.cts` extensions in `cli/syntax.mjs` and `cli/dependencies.mjs`.
- Added C (`.c`) language support via bundled `tree-sitter-cpp.wasm` and a standalone Clang C11 observer driver (`cli/c/driver.mjs`).
- Added Bash/Shell (`.sh`, `.bash`) discovery and observation via bundled `tree-sitter-bash.wasm` and `cli/bash/driver.mjs`.
- Split entry emitters into `cli/app/convert-entry.mjs` and loop/assignment emitters into `cli/translate-loops.mjs`.

## 0.1.4 — 2026-12-25

- Published [scoped npm 0.1.4](https://www.npmjs.com/package/@vincentkoc/blood-anything/v/0.1.4) on 2026-12-26 and verified archive integrity, native and standalone clients, and strict TypeScript bindings.
- Publish checksum-verified source and scoped npm archives on GitHub. Verify a fresh archive install with the native shipping demo, standalone client and strict TypeScript consumer.
- Point the stable Homebrew formula and public installation check at the checksum-verified v0.1.4 source release.
- Let another account run an exported app after a mode-preserving copy. Respect the caller’s umask and keep recordings and gate evidence private.
- Accept Blood 0.0.21 and 0.0.22 on PATH. Show unsupported versions and the accepted alternatives in `doctor`. The installer and Homebrew still provide 0.0.19.
- Install the current scoped npm release when following the project skill, with npm lifecycle scripts disabled.

## 0.1.3 — 2026-12-24

- Point the stable Homebrew formula and public installation check at the checksum-verified v0.1.3 source release.
- Verify public Homebrew tap access through anonymous Git without a separate REST API request.
- Document how to install the checksum-verified npm archive from GitHub when npm is behind.
- Accept Blood 0.0.20 from PATH in the Node CLI and record the full compiler banner in new gate receipts.

## 0.1.2 — 2026-12-23

- Point the stable Homebrew formula and public installation check at the checksum-verified v0.1.2 source release.
- Use the current scoped npm release in the install guide and all eight READMEs. Prepare version 0.1.2.
- Record the input and trap location in the gate failure, report the completed comparisons, and count inputs left unrun. A trapped runner cannot grant approval.
- Map TypeScript string-literal union results to the string wire type. Continue checking explicit signatures against source annotations.
- Identify the input when the Node original throws or returns a nonportable value. Stop the gate when the original cannot provide a reference result.
- Stage a regular package.lock with the Blood sources and include it in the package fingerprint in both frontends.
- Exclude the compiler-owned .blood directory from application source staging and from the post-build package check.
- Identify the importing file and line during bridge setup when Node needs an explicit local file name.
- Tell users to run record when gate, diff or confidence reaches a bridged workspace without a baseline.
- Record typeless Node modules while preserving strict stderr checks. Include a short stderr excerpt when the original writes to that stream.

## Post-0.1.1 distribution verification

- Point Homebrew and current Git installation examples at the checksum-verified v0.1.1 preview. Anonymous Git npx installation and the prepare-only demo passed. The refreshed [public tap smoke](https://github.com/vincentkoc/blood-anything/actions/runs/51300322954) verified stable Homebrew on Apple Silicon macOS 15. Scoped npm 0.1.1 publication is verified with the native shipping demo and typed bindings.

## 0.1.1 — 2026-12-23

Developer preview with macOS skill validation and clearer porting and installation guidance. Publication channels are verified separately.

- Resolve the isolated skill-check sandbox before verifying containment, avoiding false resource failures on macOS temporary-directory aliases. Verify the project-scoped skill installation on both macOS and Linux CI.
- Validate release-candidate metadata separately from the published stable Homebrew version, keeping the current archive and compiler checksum checks intact.
- Explain the porting workflow and Blood’s native runtime in all eight READMEs, with the generated shipping function, a concrete boundary failure and tested next steps.
- Link the live skills.sh entry and record the verified Git npx, Apple Silicon Homebrew and published-main skill checks separately from pending npm registry publication.
- Default the agent skill to an existing trusted CLI and static planning. Require scoped installation and review of dependency changes without an automatic commit. Pin the released source commit, skip npm lifecycle scripts, and preserve authorization for writes, routing and rollback.

## 0.1.0 — 2026-12-23

Initial GitHub developer preview with a pinned Git installation and stable Homebrew formula. Scoped npm registry publication remains pending.

- Discover and convert supported Python, JavaScript, TypeScript, Ruby, Go and Rust functions to Blood. Compare original and native results, including Rust `Option` and `Result` returns.
- Challenge ports with recorded, fresh and nearby samples, native tests, predicates and planted faults. Export libraries and independent clients after verification; passing samples are not a correctness proof.
- Compare CLI and local HTTP applications, preserve counterexamples, and inspect explicit routing, shadow and rollback states.
- Package a Node 24+ CLI, typed JavaScript bindings, six offline parsers, executable examples and a project-local agent skill. Homebrew bundles the pinned Blood 0.0.19 compiler and standard library.
- Verify stable Homebrew from the checksum-verified source archive and retain HEAD coverage. Add an explicitly manual public tap smoke workflow for a fresh macOS runner.
- License the project under MIT and use `@vincentkoc/blood-anything` as the intended npm identity. The executable remains `blood-anything`.
- Preserve versioned LLVM linkers in the installed CLI smoke test while keeping Python and unrelated host tools off its isolated PATH.
- Resolve stored source, workload and application references from the physical workspace directory so symlinked project paths work across recording, native calls and grading. Affected prerelease workspaces need fresh recordings.
- Match workload facade hooks to Node's physical module URLs so imports through symlinked paths retain capture and profiling without changing the original module's exports or URL.
- Install Homebrew's optional formula test gems on fresh macOS CI runners before isolated formula verification.
- Pass and validate the harness's Node and npm directory explicitly across Homebrew's environment filtering, with a tools-only preflight before the native suites.
