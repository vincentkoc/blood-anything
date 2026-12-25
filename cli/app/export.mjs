import { readFileSync } from "node:fs";
import { join } from "node:path";
import { requireCleanRecheck } from "../recheck.mjs";
import { currentVerifier } from "../verifier.mjs";
import { loadApp, sourceCurrent } from "./record.mjs";
import { locked, fileHash } from "../workspace.mjs";
import {
  ensure,
  requireExecutable,
  newDirectory,
  readJson,
  write,
  digest,
  save,
} from "../system.mjs";

export function exportApp(dir, output) {
  return locked(dir, async () => {
    const target = loadApp(dir);
    const file = join(dir, "app-gate.json");
    const gate = readJson(file);
    ensure(
      gate.status === "PASS" &&
        gate.original_rechecked === true &&
        gate.kind === target.spec.kind &&
        gate.recording_sha256 === target.recording_sha256 &&
        gate.candidate === "package" &&
        gate.matched === target.expected.length &&
        gate.total === gate.matched,
      "export needs a current passing application package gate",
    );
    currentVerifier(gate);
    const proof = readJson(join(dir, ".blood", "app-approval.json"));
    requireCleanRecheck(proof);
    ensure(
      proof.receipt_sha256 === fileHash(file) && proof.gate_id === gate.gate_id,
      "application gate changed after approval",
    );
    await sourceCurrent(target);
    const path = join(dir, ".blood", "app");
    requireExecutable(path);
    const bytes = readFileSync(path);
    ensure(
      digest(bytes) === gate.binary_sha256 &&
        fileHash(file) === proof.receipt_sha256 &&
        loadApp(dir).recording_sha256 === gate.recording_sha256,
      "application or evidence changed during export",
    );
    const contract = {
      schema: 1,
      kind: gate.kind,
      gate_id: gate.gate_id,
      compiler: gate.compiler,
      binary_sha256: gate.binary_sha256,
      platform: process.platform,
      arch: process.arch,
      matched: gate.total,
    };
    // Apply release modes at creation so a restrictive umask still wins.
    newDirectory(output, 0o755);
    write(join(output, "app"), bytes, 0o755);
    save(join(output, "contract.json"), contract, 0o644);
    return { status: "EXPORTED", directory: output, ...contract };
  });
}
