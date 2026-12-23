import { lstatSync } from "node:fs";
import { join } from "node:path";
import { ensure, save } from "./system.mjs";

function marker(dir, hash) {
  ensure(/^[0-9a-f]{64}$/.test(hash), "invalid port fingerprint");
  const state = join(dir, ".blood");
  const info = lstatSync(state, { throwIfNoEntry: false });
  ensure(!info || info.isDirectory(), "invalid runner directory");
  return join(state, "shadow-" + hash + ".json");
}

// No user arguments or answers. An additional seed cannot undo a real mismatch.
export function shadowMismatch(dir, report) {
  save(marker(dir, report.port_sha256), {
    schema: 1,
    kind: "shadow_mismatch",
    gate_id: report.gate_id,
  });
}

export function checkShadow(dir, portHash) {
  ensure(
    !lstatSync(marker(dir, portHash), { throwIfNoEntry: false }),
    "shadow mismatch on this implementation. Disable the route, repair the port and gate again.",
  );
}
