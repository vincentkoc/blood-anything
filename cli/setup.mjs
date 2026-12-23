import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { ensure, newDirectory, root, write, digest } from "./system.mjs";

function resources(source, current = "") {
  const files = [];
  for (const item of readdirSync(join(source, current), {
    withFileTypes: true,
  })) {
    const path = join(current, item.name);
    if (item.isDirectory()) files.push(...resources(source, path));
    else {
      ensure(item.isFile(), "unexpected file in packaged skill");
      files.push([path, readFileSync(join(source, path))]);
    }
  }
  return files.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function setup([project = "."], flags = {}) {
  const agent = flags.agent ?? "codex";
  ensure(
    ["codex", "claude", "universal"].includes(agent),
    "choose codex, claude or universal",
  );
  let destination = realpathSync(project);
  ensure(lstatSync(destination).isDirectory(), "expected an existing project");
  for (const dir of [
    agent === "claude" ? ".claude" : ".agents",
    "skills",
    "blood-anything",
  ]) {
    destination = join(destination, dir);
    const stat = lstatSync(destination, { throwIfNoEntry: false });
    ensure(
      !stat || stat.isDirectory(),
      "refusing to follow a link or file in the skill path",
    );
    if (dir === "blood-anything")
      ensure(
        !stat,
        "project skill already exists; inspect local edits before updating",
      );
  }
  const files = resources(join(root, "skills", "blood-anything"));
  ensure(
    files.some(([file]) => file === "SKILL.md"),
    "incomplete packaged skill",
  );
  const preview = Boolean(flags["dry-run"]);
  if (!preview) {
    newDirectory(destination);
    const directories = new Set();
    for (const [file, data] of files) {
      const parent = dirname(file);
      if (parent !== "." && !directories.has(parent)) {
        mkdirSync(join(destination, parent), { recursive: true, mode: 0o700 });
        directories.add(parent);
      }
      write(join(destination, file), data);
    }
  }
  return {
    status: preview ? "PREVIEW" : "INSTALLED",
    agent,
    directory: destination,
    files: files.map(([file, data]) => ({ file, sha256: digest(data) })),
  };
}

export const setupCommands = {
  setup: [
    "[PROJECT]",
    "Copy the packaged skill into an existing local project",
    {
      "dry-run": {
        type: "boolean",
        description: "Show destination and file digests without writing",
      },
      agent: {
        type: "string",
        description: "codex (default), claude or universal",
      },
    },
    setup,
  ],
};
