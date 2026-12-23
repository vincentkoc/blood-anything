# Use a project agent

Run `blood-anything setup --dry-run` in a consumer checkout. Review the bundled paths, then run `blood-anything setup` to create a local `.agents/skills/blood-anything` copy. Use `--agent claude` for `.claude/skills`. Existing skills are left alone. The [installation guide](install.md) covers the skills CLI and Git installation. Browse the [blood-anything listing](https://www.skills.sh/vincentkoc/blood-anything/blood-anything) for the repository skill.

Read the installed workflow anywhere with `blood-anything guide`. Choose `semantics`, `verification`, `delivery`, `projects` or `apps` to load just one section, e.g. `blood-anything guide semantics`. These are the same files that `setup` copies, even outside a checkout.

For a repeatable trial, [grade a submitted port](skill-evaluation.md) in a disposable project. The four tasks cover Unicode, recovery from a failed gate, a Rust quote and a fallible stock check with exact error payloads.

## Give the agent a stopping point

From a checkout with the [HTML example](../examples/escape), try this request:

> Use `$blood-anything` to compare `examples/escape/port.blood` with Python’s `html.escape` through `examples/escape/escape.py`. Use the supplied cases and properties with seed 42 and count 200. Keep callers unchanged. Report the first mismatch or the passing sample size, including any input restrictions. Explain what happens when the input is already escaped.

[Run the same check yourself](gate.md#freeze-properties) to compare results.

If work stops, run `blood-anything brief DIR` with the workspace path. For several workspaces, use `blood-anything summary ROOT --view open` to find unfinished work and `blood-anything summary ROOT --view restricted` to see approvals with integer limits. Keep raw inputs and paths out of shared reports.

## Check an independent build

> Use $blood-anything to check the trusted sample and candidate I supplied. Use the digest from the original job. Report the scope, calls checked and any mismatch group. Leave the live workspace and routing untouched.

See [the two-job walkthrough](contracts.md) for how to create, transfer and verify these inputs. Only the source job can tell you whether the live gate is still current.

## Ask for an assessment

> Use $blood-anything to list unsupported exports, propose the first small boundary and identify missing checks. Do not execute project code.

`summary` returns a compact inventory with counts for the entire scope and one page of relative locations. `inspect` takes the opaque ID of a row and returns a proposed signature where available, risk flags, cycle size, a next step and current comparison totals when available.

```sh
blood-anything summary examples/shop --limit 5 --json
blood-anything summary examples/shop --view issues --json
blood-anything summary examples/shop --workspaces .ports/shop --view open --json
blood-anything summary examples/shop --workspaces .ports/shop --view restricted --json
blood-anything inspect examples/shop ID --workspaces .ports/shop --json
```

Use `--workspaces` only with an existing trusted workspace or its parent. Omit it to inventory the source alone. Follow `next_offset` with `--offset` until it is null. The default page holds up to 12 rows and `--limit` accepts 1 through 50. The compact JSON payload is bounded to 16 KiB. Long identifiers may be abbreviated. Unmatched workspaces are counted without their paths. IDs derive from the relative path, source line and function name. Edits can move them. Start a new scan after changes.

`open` includes functions with missing, stale, ambiguous or failing evidence. `restricted` lists current passes with a narrower integer domain. These still count as tested. The agent sees the flag and call count. Use `confidence` locally to review exact bounds against callers. `issues` includes skipped files, unsupported exports, unresolved imports, generated files and unmatched workspaces. Zero open functions says nothing about unhandled exports, callers, side effects, or app behavior.

## Connect a local MCP client

Use the installed CLI as a stdio server. Replace these example paths with absolute paths on your machine. Clients that support `mcpServers` can use the following configuration.

```json
{
  "mcpServers": {
    "blood": {
      "command": "blood-anything",
      "args": ["mcp", "/path/to/project", "--workspaces", "/path/to/ports"]
    }
  }
}
```

| Tool | Arguments | Result |
| --- | --- | --- |
| `blood_summary` | Optional `view`, `limit`, `offset` | One page from the configured roots |
| `blood_inspect` | `id` from a function row | One candidate and current evidence |
| `blood_guide` | Optional `topic` | Installed skill or one of its references |

The process reads local files on each request, pins directory identity at startup and refuses a replaced root. It opens no network listener and exposes no writes, shell, arbitrary path lookup, or execution of the inspected source. It reserves stdout for MCP. Omit `--json` and restart after moving a project. Input validation, the process boundary and client configuration still matter. Use trusted repositories and workspaces. Read-only access is not a sandbox.

The client sees paths relative to the configured root, names, risk labels, counts and advice. Treat these as private project data, especially when using a hosted model. Detailed gate logs, counterexample values, property labels and absolute workspace paths stay local. For a report with identifiers removed, use `blood-anything report DIR`. Inspect the local `brief` and original code before any conversion, repair or routing change.
