import { lstatSync, realpathSync } from "node:fs";
import { ensure } from "../system.mjs";
import { workspaceOption } from "../obligations.mjs";

function pin(path) {
  const info = lstatSync(path);
  ensure(info.isDirectory(), "expected a project or workspace directory");
  const fixed = realpathSync(path);
  return () => {
    const current = lstatSync(fixed);
    ensure(
      current.isDirectory() &&
        current.ino === info.ino &&
        current.dev === info.dev,
      "configured directory changed",
    );
    return fixed;
  };
}

// Load the SDK only for this command. The client can never choose a filesystem root.
export async function start([path], flags = {}) {
  ensure(!flags.json, "MCP owns standard output. Omit --json.");
  const root = pin(path),
    workspaces = flags.workspaces ? pin(flags.workspaces) : null;
  const { serve } = await import("./server.mjs");
  return serve(() => ({ root: root(), workspaces: workspaces?.() }));
}

export const mcpCommands = {
  mcp: [
    "ROOT",
    "Serve read-only project tools over MCP stdio",
    workspaceOption,
    start,
  ],
};
