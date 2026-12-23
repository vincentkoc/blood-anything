import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepare, record } from "../../cli/workspace.mjs";

export function project(
  t,
  code = "export const fee=(n:number):boolean=>n>=0;\n",
  name = "source.mts",
) {
  const base = mkdtempSync(join(tmpdir(), "blood-case-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const src = join(base, name),
    dir = join(base, "work");
  writeFileSync(src, code);
  return { base, src, dir };
}

export async function fixture(t, code, flags = {}) {
  const paths = project(t, code);
  await prepare([paths.src, "fee", paths.dir], { draft: true, ...flags });
  await record(paths.dir);
  return paths;
}
