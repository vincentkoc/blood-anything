import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ensure, run } from "../system.mjs";
import { compilerGuide } from "./guide.mjs";
import { stageArchive } from "./archive.mjs";
import { release } from "./release.mjs";

function vacant(path) {
  ensure(
    !lstatSync(path, { throwIfNoEntry: false }),
    "destination already exists. Choose a new path.",
  );
}

function unpack(archive, dir, version) {
  mkdirSync(dir, { mode: 0o700 });
  run("tar", ["-xzf", archive], { cwd: dir, timeout: 120000 });
  for (const name of ["blood", "std-store/sysroot.k2"]) {
    ensure(
      lstatSync(join(dir, name), { throwIfNoEntry: false })?.isFile(),
      "missing " + name + " in compiler archive",
    );
  }
  const banner = run(join(dir, "blood"), ["--version"], {
    cwd: dir,
    timeout: 20000,
  })
    .toString()
    .trim();
  ensure(
    banner.split(/\s+/)[0] === "blood" && banner.split(/\s+/)[1] === version,
    "unexpected compiler version",
  );
  return banner;
}

export async function provision(action, dest, archive, pin = release()) {
  ensure(
    ["fetch", "install"].includes(action) && dest,
    "use toolchain info, fetch NEW_FILE or install NEW_DIR",
  );
  ensure(
    action === "install" || archive === undefined,
    "--archive is only for install",
  );
  const target = resolve(dest),
    parent = dirname(target);
  vacant(target);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const stage = mkdtempSync(join(parent, ".blood-install-"));
  try {
    const file = join(stage, "compiler.tar.gz");
    await stageArchive(pin, file, archive);
    if (action === "fetch") {
      // Staging is on the destination volume. Publish once, without a partial file.
      linkSync(file, target);
      return { status: "DOWNLOADED", ...pin, archive: target };
    }
    const directory = join(stage, "verified");
    const compiler = unpack(file, directory, pin.version);
    vacant(target);
    renameSync(directory, target);
    return { status: "INSTALLED", ...pin, compiler, directory: target };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export async function toolchain([action = "info", dest], flags = {}) {
  if (action === "guide") {
    ensure(
      flags.archive === undefined && flags["compiler-version"] === undefined,
      "toolchain guide reads the compiler on PATH and accepts no archive or compiler version",
    );
    return compilerGuide(dest);
  }
  if (action === "info") {
    ensure(
      !dest && flags.archive === undefined,
      "toolchain info accepts no destination or archive",
    );
    return {
      status: "OK",
      ...release(process.platform, process.arch, flags["compiler-version"]),
    };
  }
  return provision(
    action,
    dest,
    flags.archive,
    release(process.platform, process.arch, flags["compiler-version"]),
  );
}
export const toolchainCommands = {
  toolchain: [
    "[ACTION] [TOPIC_OR_DEST]",
    "Compiler info, guide [TOPIC], fetch NEW_FILE or install NEW_DIR",
    {
      "compiler-version": {
        type: "string",
        description:
          "Choose a pinned compiler release (0.0.19, 0.0.28 or 0.0.30)",
      },
      archive: {
        type: "string",
        description: "Verify and install this local release archive offline",
      },
    },
    toolchain,
  ],
};
