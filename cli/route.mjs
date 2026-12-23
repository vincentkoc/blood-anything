import { lstatSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { approved } from "./gate.mjs";
import { readJson, ensure, save } from "./system.mjs";
import { js } from "./syntax.mjs";

function file(dir) {
  ensure(lstatSync(dir).isDirectory(), "expected a port directory");
  const runtime = join(dir, ".blood");
  const info = lstatSync(runtime, { throwIfNoEntry: false });
  ensure(!info || info.isDirectory(), "invalid runner directory");
  return join(runtime, "js-route.json");
}

export function route(dir) {
  const path = file(dir);
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return { mode: "original" };
  ensure(info.isFile(), "invalid JavaScript route");
  const data = readJson(path);
  ensure(
    data?.schema === 1 &&
      ["shadow", "native"].includes(data.mode) &&
      typeof data.gate_id === "string" &&
      data.gate_id.length > 0,
    "invalid JavaScript route. Disable it and review the current gate.",
  );
  return {
    mode: data.mode,
    gate_id: data.gate_id,
    ...(data.mode === "shadow" && data.keep === true ? { keep: true } : {}),
  };
}

export function active(dir, setting) {
  const approval = approved(dir);
  ensure(
    js(approval.target.language),
    "routing requires a JavaScript or TypeScript export",
  );
  ensure(
    approval.report.gate_id === setting.gate_id,
    "gate changed. Review and select a route again.",
  );
  return approval;
}

export function switchRoute(dir, mode, { keep = false } = {}) {
  ensure(!keep || mode === "shadow", "only shadow may retain mismatches");
  const path = file(dir);
  if (mode === "original") {
    if (lstatSync(path, { throwIfNoEntry: false })) unlinkSync(path);
    else {
      const meta = readJson(join(dir, "bridge.json"));
      ensure(
        meta?.format === "blood-anything/node@1" && js(meta.language),
        "expected a JavaScript or TypeScript workspace",
      );
    }
    return { status: "OK", mode };
  }
  ensure(["shadow", "native"].includes(mode), "unknown routing mode");
  const { target, report } = approved(dir);
  ensure(
    js(target.language),
    "routing requires a JavaScript or TypeScript export",
  );
  save(path, {
    schema: 1,
    mode,
    gate_id: report.gate_id,
    ...(keep ? { keep: true } : {}),
  });
  const chosen = route(dir);
  ensure(
    chosen.mode === mode && chosen.gate_id === report.gate_id,
    "route changed during selection",
  );
  active(dir, chosen);
  return { status: "OK", ...chosen };
}

export function routeStatus(dir) {
  let current = { mode: "unknown" };
  try {
    current = route(dir);
    if (current.mode === "original") {
      const meta = readJson(join(dir, "bridge.json"));
      ensure(
        meta?.format === "blood-anything/node@1" && js(meta.language),
        "expected a JavaScript or TypeScript workspace",
      );
    } else active(dir, current);
    return { status: "OK", ...current };
  } catch (e) {
    return { status: "ERROR", ...current, error: e.message };
  }
}

export const routeCommands = {
  route: [
    "DIR",
    "Inspect the selected JavaScript route and gate",
    {},
    ([dir]) => routeStatus(dir),
  ],
  shadow: [
    "DIR",
    "Compare through a JS wrapper and return the original",
    {
      keep: {
        type: "boolean",
        description:
          "Store a mismatching call and original result in the private regression history",
      },
    },
    ([dir], flags) => switchRoute(dir, "shadow", flags),
  ],
  enable: [
    "DIR",
    "Use this exact approved binary in wrapped JS calls",
    {},
    ([dir]) => switchRoute(dir, "native"),
  ],
  disable: [
    "DIR",
    "Return wrapped JS callers to the original",
    {},
    ([dir]) => switchRoute(dir, "original"),
  ],
};
