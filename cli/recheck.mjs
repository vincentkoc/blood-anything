import { existsSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ensure, readJson, save } from "./system.mjs";
import { fileHash } from "./workspace.mjs";

// Run under the workspace writer lock. Keep historical answers readable, but
// suspend delivery before executing the live source. Only a new gate can
// restore approval after a disagreement, an error or an interrupted run.
export async function recheck(dir, kind, compare) {
  const app = kind === "app";
  const prefix = app ? "app-" : "";
  const file = join(dir, prefix + "gate.json");
  const receipt = existsSync(file) ? readJson(file) : null;
  if (receipt?.status !== "PASS" || (app && receipt.candidate !== "package"))
    return compare();
  const path = join(dir, ".blood", prefix + "approval.json");
  const proof = readJson(path);
  ensure(
    proof.gate_id === receipt.gate_id &&
      proof.receipt_sha256 === fileHash(file),
    "gate receipt changed after approval",
  );
  if (Object.hasOwn(proof, "source_check"))
    return { ...(await compare()), requires_gate: true };
  const pending = { ...proof, source_check: "RUNNING" };
  save(path, pending);
  try {
    const comparison = await compare();
    ensure(
      isDeepStrictEqual(readJson(path), pending) &&
        fileHash(file) === proof.receipt_sha256,
      "approval changed during source recheck",
    );
    const failed = comparison.status !== "PASS";
    save(path, failed ? { ...proof, source_check: "FAIL" } : proof);
    return failed ? { ...comparison, requires_gate: true } : comparison;
  } catch (error) {
    if (isDeepStrictEqual(readJson(path), pending))
      save(path, { ...proof, source_check: "ERROR" });
    throw error;
  }
}

export function requireCleanRecheck(proof) {
  ensure(
    !Object.hasOwn(proof, "source_check"),
    "live source check failed or was interrupted. Run a new gate before delivery",
  );
}
