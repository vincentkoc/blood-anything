# Evaluate an installed skill

The exercise runner checks a submitted Blood port. It starts no agent, sends no data to a model and charges no inference fees. Use a trusted machine with the compiler and source runtime installed. The repair exercise runs the bundled Python original and a deliberately broken Blood port during setup. Grading compiles and executes submitted code and tests. Review them first.

## Run a trial

```sh
blood-anything exercise list
blood-anything exercise start unicode .ports/trial-1
# Give the project and TASK.md to the agent. Wait for its completed port.
blood-anything exercise grade unicode .ports/trial-1 --json
```

Use a fresh consumer directory per trial. `start` installs the packaged skill under `.agents/skills` and writes the task and fixtures. Keep the agent in that directory. Ensure the CLI is on its PATH. Ask it to follow `TASK.md` without hints, and keep the prompt and tool versions identical between trials. Avoid competing global skills. Changing the skill in a disposable trial copy lets you compare revisions on the same CLI.

| Task | Runtime | Required work | Extra cases |
| --- | --- | --- | --- |
| `unicode` | TypeScript on Node | Preserve the JS length threshold for multibyte labels and surrogate pairs | 10 |
| `repair` | Python | Fix a passing-on-examples shipping mistake. Preserve the failing threshold as a regression and both predicates | 7 |
| `inventory` | Rust | Preserve exact tagged results and error order through private helpers. Keep both tests and five predicates | 10 |
| `rust` | Rust | Translate the package rate, including its private zone helper, range boundaries, native tests and predicates | 8 |

## Read the result

Grading requires the original task inputs, the requested function, a current gate, all supplied cases and requirements, a full input range and at least 50 requested probes per group. It also checks for changed JavaScript routing. It recompiles the submitted Blood code in a clean directory with fresh original observations, 64 probes requested per group and seed 119839. A second check covers the task-specific cases. The grader leaves the submission and its evidence intact.

A pass requires both comparisons to succeed. Exit 1 reports a counterexample. Exit 2 covers missing, stale or weakened submissions and tool errors. When a new failing case is found, save the reported arguments as a JSON array of rows, run `challenge DIR FILE` against the submitted workspace to preserve the failure there, then repair and recheck. Never deliver the failed submission.

The cases are public and may overlap generated probes. They are regression checks, not a blind benchmark. Inspect the code for lookups that memorize examples. Review the agent's account of coverage, decisions and uncertainty, and check its command history separately if reproducing a seed matters. A passing port cannot prove which intermediate actions the agent took. Compare repeated trials, failures, review time and cost before claiming a skill improves results. CI exercises scripted solutions and a plausible incorrect one. Those tests evaluate the grader itself.

## Distribution

The canonical package lives at [skills/blood-anything](../skills/blood-anything). The skill ships in this repository and the CLI package. A local installation and a directory listing are different events.

1. Run `python3 scripts/check_skill.py` from a checkout. It asks the pinned skills CLI to copy the skill into a disposable project with an isolated agent profile and [telemetry disabled](https://www.skills.sh/docs/cli). It checks each bundled resource against the repository and rejects broken reference paths.
2. Run `node scripts/smoke_node.mjs` to check the packed CLI. Compare `blood-anything guide` and its topics with the installed skill. Exercise the use cases above, including a known wrong submission.
3. Keep using `blood-anything setup` or the [checkout instructions](install.md#add-a-skill-to-one-project). Neither requires an npm release, a second repository or a global skill.

### Published listing

On 2026-12-23, the [blood-anything directory entry](https://www.skills.sh/vincentkoc/blood-anything/blood-anything) showed the correct skill name, repository link, instructions and eight reference links from [published main at `73d25157`](https://github.com/vincentkoc/blood-anything/tree/73d25157d444e227e69383c436c1a02c05984ffb/skills/blood-anything). A public project installation copied all seven files byte-for-byte from that revision. Its setup instructions differ from the skill bundled in the `v0.1.0` CLI.

This records an observed listing and installation, not an audit result or a guarantee that later edits have refreshed. Check the rendered instructions and linked revision again when verifying a new skill revision. Keep the canonical skill in this repository. No separate repository or directory submission is needed.
