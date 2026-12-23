# Compare whole programs

## CLI

```sh
blood-anything app record examples/app/cli.json .ports/greeter
blood-anything app gate .ports/greeter --package examples/app/blood
blood-anything app replay .ports/greeter --binary .ports/greeter/.blood/app
```

[The manifest](../examples/app/cli.json) specifies an argv array and a nonempty list of cases. Each case accepts an optional array of string `args` and UTF-8 text `stdin`. Each command runs directly, without a shell, from the manifest's directory. A case has a 30-second timeout. Nonzero exit codes are valid observations. Signals fail the check.

The recording stores the exit code and exact stdout and stderr bytes, encoded in base64. When bytes differ, the report names the one-based case, stream, first differing zero-based byte offset, and both lengths. The comparison excludes files, databases, timings and other side effects. Use isolated, repeatable fixtures. No filesystem reset happens between calls.

`--package` copies top-level regular `.blood` files from a self-contained package to a clean build directory. Blood checks, lints and builds it. A passing package gate saves the exact executable under `.blood/app`. You can also compare an already built executable with `--binary`. No claim about how an external executable was built can be made from replay alone.

## Local HTTP

To try the included health endpoint, run `python3 examples/app/health.py` in a separate terminal. It listens on loopback port 8080. Then run these commands from the checkout.

```sh
blood-anything app record examples/app/http.json .ports/health
blood-anything app gate .ports/health --package examples/app/http
# The original may now be stopped with Ctrl-C in its terminal.
blood-anything app replay .ports/health --binary .ports/health/.blood/app
```

For an HTTP manifest, `--package` builds a server and `--binary` starts an existing one. The program must listen on an ephemeral IPv4 loopback port and print its decimal port followed by a newline to stdout within ten seconds. Keep stdout reserved for that line. The driver runs the cases and stops its own child. The example server handles just these small GET fixtures.

For existing servers, run two trusted instances with the same fixture data, one on each loopback port. Save a manifest like this as `requests.json`.

```json
{
  "kind": "http",
  "port": 8080,
  "compare_headers": ["content-type", "location"],
  "cases": [
    {"path": "/items/1"},
    {"path": "/missing"},
    {"path": "/echo", "method": "POST", "headers": {"Content-Type": "text/plain"}, "body": "cat"}
  ]
}
```

```sh
blood-anything app record requests.json .ports/api
blood-anything app replay .ports/api --port 8081
blood-anything app gate .ports/api --port 8081
```

The driver connects to `127.0.0.1` only and does not follow redirects. The target port must differ from the original. The default method is GET. Bodies are UTF-8 text on input. The comparison covers status, the selected response headers and exact response body bytes. The default headers are Content-Type and Location. A response with the same status but one additional byte fails. Reset any mutable fixtures before each comparison. Keep credentials and personal data out of the manifest and responses.

## Evidence

`app replay` checks the candidate against the recording without running the original. `app gate` also rechecks the original and records the latest result in `app-gate.json`. A change to the manifest requires a new recording. Only deploy an artifact that matches a current passing package receipt. A previous executable can remain on disk after a failed check. There is no automatic deployment, proxy, traffic capture or proof that an external service avoided fallbacks.
