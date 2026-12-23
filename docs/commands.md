# Command reference

Use `blood-anything help COMMAND` for option descriptions. Run `blood-anything help --json` to inspect the whole catalog or `blood-anything help COMMAND --json` for one entry. Both work offline without a compiler.

For a script, append `--json` to the command. The `mcp` server reserves standard output for its protocol. A mismatch exits with 1. Invalid input, an unavailable tool or exhausted probes exit with 2.

In the tables, start each invocation with `blood-anything`. Brackets mark optional arguments. Options taking a value appear with `VALUE`. A signed integer range takes two numbers, such as `--int-range -10 20`.

See [installation](install.md), [translation](conversion.md), [project migration](projects.md), [verification](verifier.md), [rollout](rollout.md) and [application contracts](apps.md).

## Get started

| Invocation | Purpose | Options |
| --- | --- | --- |
| `demo NEW_DIR` | Run an installed example and verify the result with native consumers | `--example VALUE`, `--language VALUE`, `--with-skill`, `--prepare-only` |
| `doctor` | Check Blood, Clang and optional source runtimes | `--language VALUE`, `--build` |
| `toolchain [ACTION] [TOPIC_OR_DEST]` | Compiler info, guide [TOPIC], fetch NEW_FILE or install NEW_DIR | `--archive VALUE` |
| `setup [PROJECT]` | Copy the packaged skill into an existing local project | `--dry-run`, `--agent VALUE` |
| `guide [TOPIC]` | Read the bundled skill offline (workflow, semantics, projects, verification, delivery, apps) | — |
| `exercise ACTION [TASK] [DIR]` | List, start or grade a trusted local skill exercise | — |
| `selftest` | Run a correct port and planted failures in a disposable workspace | `--all` |
| `verifier` | Identify the installed verifier, parsers and source drivers | — |

## Choose a boundary

| Invocation | Purpose | Options |
| --- | --- | --- |
| `projects [FOLDER]` | Compare candidate counts across immediate subdirectories without executing them | `--limit VALUE`, `--offset VALUE`, `--max-files VALUE` |
| `analyze [ROOT]` | List top-level functions without loading source modules | — |
| `plan [ROOT]` | Classify automatic and manual ports without executing them | `--function VALUE`, `--types VALUE` |
| `project [ROOT]` | Group local dependencies and cycles before migrating a project | — |
| `obligations [ROOT]` | Inventory function coverage and exports still needing review | `--workspaces VALUE` |
| `next [ROOT]` | Suggest a dependency-aware next step without executing it | `--workspaces VALUE` |
| `summary [ROOT]` | Page through compact migration status without running project code | `--workspaces VALUE`, `--view VALUE`, `--offset VALUE`, `--limit VALUE` |
| `inspect ROOT ID` | Describe one candidate using its summary ID | `--workspaces VALUE` |
| `worth-it ROOT SCRIPT` | Profile a trusted Python or ESM workload and estimate the benefit ceiling | `--limit VALUE`, `--min-calls VALUE` |
| `capture SOURCE FUNCTION SCRIPT NEW_CASES` | Save verified input rows from a trusted Python or ESM workload | — |

## Translate and record

| Invocation | Purpose | Options |
| --- | --- | --- |
| `convert SOURCE FUNCTION NEW_DIR` | Translate, record and verify a trusted function | `--types VALUE`, `--cases VALUE`, `--int-range LOW HIGH`, `--port VALUE`, `--from-tests VALUE`, `--tests VALUE`, `--props VALUE`, `--seed VALUE`, `--count VALUE` |
| `go SOURCE FUNCTION NEW_DIR` | Translate, record and verify a trusted function | `--types VALUE`, `--cases VALUE`, `--int-range LOW HIGH`, `--port VALUE`, `--from-tests VALUE`, `--tests VALUE`, `--props VALUE`, `--seed VALUE`, `--count VALUE` |
| `bridge SOURCE FUNCTION NEW_DIR` | Create a reviewable workspace without loading the original | `--types VALUE`, `--cases VALUE`, `--int-range LOW HIGH`, `--draft`, `--port VALUE` |
| `record DIR [FUNCTION] [CASES] [NEW_DIR]` | Capture and pin trusted source behavior | `--from-tests VALUE`, `--draft` |
| `props DIR RULES` | Validate and freeze scalar properties against the original | — |
| `batch MANIFEST [NEW_DIR]` | Convert only the trusted units named in a manifest | `--resume`, `--dry-run` |
| `brief DIR` | Resume a port with a suggested command and baseline requirements | — |
| `status [ROOT]` | Summarize workspaces without loading or building sources | — |

## Check behavior

| Invocation | Purpose | Options |
| --- | --- | --- |
| `build DIR` | Check, lint and compile in a disposable Blood package | — |
| `diff DIR` | Compare only the recorded rows without granting approval | — |
| `gate DIR` | Compile, test, repeat and compare recorded, fresh and nearby inputs | `--seed VALUE`, `--count VALUE` |
| `coverage DIR` | Inspect recorded arguments, duplicates and missing edges | — |
| `confidence DIR` | Compare observed and verified coverage under a current approval | — |
| `challenge DIR CASES` | Check additional inputs against an approved runner and retain failures | — |
| `fuzz DIR` | Try distinct inputs beyond a passing gate and retain counterexamples | `--seed VALUE`, `--count VALUE` |
| `shrink DIR` | Reduce a reproducible mismatch without editing the gate or inputs | `--budget VALUE` |
| `canary DIR` | Verify real answers and reject in-memory controls with every answer changed | — |
| `mutate DIR` | Test isolated operator edits against approved calls | `--limit VALUE`, `--strict` |
| `drift DIR` | Replay a trusted original against its historical answers without rebaselining | `--source VALUE` |
| `report DIR` | Summarize current function evidence without including call data | `--junit VALUE`, `--markdown VALUE` |
| `contract OPERATION SOURCE [DEST]` | Save a private sample (save DIR NEW_FILE), inspect FILE, check FILE PORT or test an export (client FILE DIR) | `--require-gate`, `--require-full-range`, `--sha256 VALUE` |

## Deliver and maintain

| Invocation | Purpose | Options |
| --- | --- | --- |
| `call DIR CASES` | Run a JSON batch on the current approved executable | — |
| `library DIR DEST` | Export Blood source after replay in an independent consumer | `--name VALUE` |
| `export DIR DEST` | Create a host-native runner with a standalone Node binding | — |
| `compose BATCH_DIR MAIN_BLOOD NEW_DIR` | Build independent Blood libraries and a reviewed application entry point | `--name VALUE` |
| `app OP SOURCE_OR_DIR [NEW_DIR]` | Record, inspect, check drift, replay, gate or export a CLI or HTTP app. | `--method VALUE`, `--status VALUE`, `--exit VALUE`, `--offset VALUE`, `--limit VALUE`, `--package VALUE`, `--port VALUE`, `--binary VALUE` |
| `route DIR` | Inspect the selected JavaScript route and gate | — |
| `shadow DIR` | Compare through a JS wrapper and return the original | `--keep` |
| `enable DIR` | Use this exact approved binary in wrapped JS calls | — |
| `disable DIR` | Return wrapped JS callers to the original | — |
| `bench DIR` | Measure checked serial batches on both sides | `--batch-sizes VALUE`, `--rounds VALUE`, `--cases VALUE` |

## Connect an agent

| Invocation | Purpose | Options |
| --- | --- | --- |
| `mcp ROOT` | Serve read-only project tools over MCP stdio | `--workspaces VALUE` |
