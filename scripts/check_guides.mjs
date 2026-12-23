// Lint our inline relative links and literal CLI invocations. Never execute examples.
import {
  existsSync,
  readFileSync,
  realpathSync,
  readdirSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

function headings(text) {
  return new Set(
    Array.from(text.matchAll(/^#{1,6} +(.+)$/gm), (match) =>
      match[1]
        .toLowerCase()
        .replace(/[^\p{Letter}\p{Number}_ -]/gu, "")
        .replaceAll(" ", "-"),
    ),
  );
}

function inside(root, file) {
  const path = relative(root, file);
  return path !== ".." && !path.startsWith(".." + sep);
}

export function validateGuide(root, path, commands) {
  const text = readFileSync(path, "utf8");
  let links = 0,
    calls = 0;
  function reject(what) {
    throw new Error(relative(root, path) + " — " + what);
  }
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:https?:|mailto:)/.test(target)) continue;
    const [location, anchor] = target.split("#");
    const file = location ? resolve(dirname(path), location) : path;
    if (
      !inside(root, file) ||
      !existsSync(file) ||
      !inside(root, realpathSync(file))
    )
      reject("missing local target " + target);
    if (
      anchor &&
      (!statSync(file).isFile() ||
        !headings(readFileSync(file, "utf8")).has(anchor))
    )
      reject("missing heading " + target);
    links++;
  }
  const command =
    /^(?:npx (?:--yes --package=\S+|--no-install) )?(?:blood-anything|node bin\/blood-anything\.mjs) +(\S+)(.*)$/;
  for (const [, script] of text.matchAll(
    /^```(?:sh|shell|bash)\s*\n([\s\S]*?)^```/gm,
  )) {
    for (const line of script.replace(/\\\n/g, " ").split("\n")) {
      const parsed = command.exec(line.trim());
      if (!parsed) continue;
      const [, name, args] = parsed;
      calls++;
      if (["help", "--help", "--version"].includes(name)) continue;
      const info = commands.get(name);
      if (!info) reject("unknown CLI command " + name);
      for (const [, key] of args.matchAll(/\s--([a-z][\w-]*)(?=[=\s]|$)/g)) {
        if (key === "help" || (key === "json" && info.json)) continue;
        if (!Object.hasOwn(info.options, key))
          reject("unknown " + name + " option --" + key);
      }
    }
  }
  return { links, calls };
}

export function checkGuides(directory) {
  const root = realpathSync(directory);
  const catalog = JSON.parse(
    execFileSync(
      process.execPath,
      [join(root, "bin", "blood-anything.mjs"), "help", "--json"],
      { cwd: root, encoding: "utf8" },
    ),
  );
  const commands = new Map(catalog.commands.map((c) => [c.name, c]));
  const files = [join(root, "README.md")];
  const contributing = join(root, "CONTRIBUTING.md");
  if (existsSync(contributing)) files.push(contributing);
  for (const folder of ["docs", "examples", "skills"]) {
    for (const item of readdirSync(join(root, folder), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (item.isFile() && item.name.endsWith(".md"))
        files.push(join(item.parentPath, item.name));
    }
  }
  let links = 0,
    calls = 0;
  for (const file of files) {
    const counts = validateGuide(root, file, commands);
    links += counts.links;
    calls += counts.calls;
  }
  return { files: files.length, links, calls };
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length > 3)
    throw new Error("usage: node scripts/check_guides.mjs [package-root]");
  const root =
    process.argv[2] ?? fileURLToPath(new URL("../", import.meta.url));
  const { files, links, calls } = checkGuides(root);
  console.log(
    "Checked " +
      files +
      " guides, " +
      links +
      " local links and " +
      calls +
      " CLI examples.",
  );
}
