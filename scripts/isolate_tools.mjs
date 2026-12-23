import {
  accessSync,
  constants,
  readdirSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { delimiter, join, resolve } from "node:path";

// Keep compiler-selected LLVM linkers without exposing the rest of the host PATH.
export function isolateTools(destination, searchPath = process.env.PATH ?? "") {
  const directories = searchPath.split(delimiter).map((path) => resolve(path));
  const names = new Set([
    "blood",
    "clang",
    "ld",
    "as",
    "xcrun",
    "ar",
    "gcc",
    "cc",
    "ld.lld",
  ]);
  for (const directory of directories) {
    let entries;
    try {
      entries = readdirSync(directory);
    } catch (error) {
      if (["ENOENT", "ENOTDIR", "EACCES"].includes(error.code)) continue;
      throw error;
    }
    for (const name of entries) if (/^ld\.lld-\d+$/.test(name)) names.add(name);
  }
  symlinkSync(process.execPath, join(destination, "node"));
  for (const name of names) {
    for (const directory of directories) {
      const path = join(directory, name);
      try {
        if (!statSync(path).isFile()) continue;
        accessSync(path, constants.X_OK);
      } catch (error) {
        if (["ENOENT", "ENOTDIR", "EACCES"].includes(error.code)) continue;
        throw error;
      }
      symlinkSync(path, join(destination, name));
      break;
    }
  }
}
