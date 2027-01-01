import { compilerEnv } from "./toolchain/environment.mjs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { digest, root, version, ensure } from "./system.mjs";

const require = createRequire(import.meta.url);
const parsers = [
  "tree-sitter.js",
  "tree-sitter.wasm",
  ...["python", "javascript", "typescript", "ruby", "go", "rust"].map(
    (lang) => "tree-sitter-" + lang + ".wasm",
  ),
];

export function engineId(files, runtime) {
  const keys = Object.keys(files).sort();
  ensure(
    keys.length > 0 &&
      keys.every(
        (key) => typeof files[key] === "string" && files[key].length === 64,
      ),
    "incomplete verifier inputs",
  );
  return digest(
    JSON.stringify([runtime, keys.map((key) => [key, files[key]])]),
  );
}

let identity;
export function verifier() {
  const cpu = digest(compilerEnv().BLOOD_CPU ?? "");
  // The host binding is shipped from outside cli/. Recheck both copied files
  // even for a long-lived binding process that already cached its verifier.
  const client = Object.fromEntries(
    ["blood_anything/binding.mjs", "cli/outcomes.mjs"].map((name) => [
      name,
      digest(readFileSync(join(root, name))),
    ]),
  );
  const clientHash = engineId(client, "standalone");
  if (identity?.cpu_sha256 === cpu && identity.client_sha256 === clientHash)
    return identity;
  const inputs = Object.create(null);
  for (const dir of ["cli", "blood_anything/drivers"]) {
    for (const file of readdirSync(join(root, dir), { recursive: true })) {
      if (!/\.(mjs|py|rb|go\.txt|rs\.in|blood\.in)$/.test(file)) continue;
      inputs[dir + "/" + file] = digest(readFileSync(join(root, dir, file)));
    }
  }
  for (const pin of ["verify", "verify-0.0.28", "verify-0.0.30"]) {
    for (const file of ["package.blood", "package.lock"]) {
      const name = "cli/toolchain/" + pin + "/" + file;
      inputs[name] = digest(readFileSync(join(root, name)));
    }
  }
  Object.assign(inputs, client);
  for (const file of parsers) {
    const path = require.resolve("@vscode/tree-sitter-wasm/wasm/" + file);
    inputs["grammars/" + file] = digest(readFileSync(path));
  }
  const runtime = {
    version,
    node: process.version,
    arch: process.arch,
    platform: process.platform,
    cpu_sha256: cpu,
  };
  identity = Object.freeze({
    status: "OK",
    schema: 1,
    ...runtime,
    client_sha256: clientHash,
    verifier_id: engineId(inputs, runtime),
    components: Object.keys(inputs).length,
  });
  return identity;
}

export function currentVerifier(receipt) {
  ensure(
    receipt.verifier_id === verifier().verifier_id,
    "verifier changed since approval; rerun the gate",
  );
}

export const verifierCommands = {
  verifier: [
    "",
    "Identify the installed verifier, parsers and source drivers",
    {},
    verifier,
  ],
};
