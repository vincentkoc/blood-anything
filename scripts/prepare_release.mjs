// Prepare reviewable local artifacts; this command never tags or publishes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPackage } from "./check_distributions.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
function git(args, options = {}) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    ...options,
  });
}
assert.equal(
  process.argv.length,
  3,
  "usage: node scripts/prepare_release.mjs NEW_DIRECTORY",
);
assert.equal(
  git(["status", "--porcelain"]).trim(),
  "",
  "commit reviewed source before preparing a release",
);
const commit = git(["rev-parse", "HEAD"]).trim();
const output = resolve(process.argv[2]);
const parent = realpathSync(dirname(output));
assert.equal(parent, dirname(output), "output parent must be a physical path");
const local = relative(root, output);
assert.ok(
  local === ".." || local.startsWith(".." + sep),
  "choose a release directory outside the checkout",
);
mkdirSync(output, { mode: 0o700 });
try {
  const version = JSON.parse(git(["show", commit + ":package.json"])).version;
  const source = "blood-anything-" + version + "-source.tar.gz";
  git([
    "archive",
    "--format=tar.gz",
    "--prefix=blood-anything-" + version + "/",
    "--output=" + join(output, source),
    commit,
  ]);
  const stage = join(output, ".source");
  mkdirSync(stage, { mode: 0o700 });
  execFileSync("tar", [
    "-xzf",
    join(output, source),
    "--strip-components=1",
    "-C",
    stage,
  ]);
  const packed = checkPackage(
    JSON.parse(
      execFileSync(
        "npm",
        ["pack", "--ignore-scripts", "--json", "--pack-destination", output],
        { cwd: stage, encoding: "utf8" },
      ),
    )[0],
  );
  rmSync(stage, { recursive: true, force: true });
  assert.equal(
    git(["rev-parse", "HEAD"]).trim(),
    commit,
    "HEAD changed during preparation",
  );
  assert.equal(
    git(["status", "--porcelain"]).trim(),
    "",
    "source changed during preparation",
  );
  const files = [packed.filename, source].map((name) => {
    const bytes = readFileSync(join(output, name));
    return {
      name: basename(name),
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  });
  const manifest = {
    name: packed.name,
    version: packed.version,
    commit,
    files,
  };
  writeFileSync(
    join(output, "release.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const manifestHash = createHash("sha256")
    .update(readFileSync(join(output, "release.json")))
    .digest("hex");
  writeFileSync(
    join(output, "SHA256SUMS"),
    [...files, { name: "release.json", sha256: manifestHash }]
      .map((file) => file.sha256 + "  " + file.name)
      .join("\n") + "\n",
  );
  console.log(JSON.stringify(manifest, null, 2));
} catch (error) {
  rmSync(output, { recursive: true, force: true });
  throw error;
}
