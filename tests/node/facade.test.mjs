import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../../cli/syntax.mjs";
import { defaultExport, facadeHooks } from "../../cli/workload/facade.mjs";
import { project } from "./fixture.mjs";

test("the temporary facade preserves the default export, unrelated exports and real source URL", async (t) => {
  const { src, base } = project(
    t,
    "export default 71; export const file=import.meta.url; export const price=(s:string)=>s.length; export function other(n:number){return n+1}",
    "fees #2.mts",
  );
  const watch = join(base, "observe.mjs");
  writeFileSync(watch, "export const wrap=(fn,key)=>x=>[key,fn(x)]");
  const hooks = registerHooks(
    facadeHooks(
      [
        [
          src,
          {
            names: [{ name: "price", key: 2 }],
            hasDefault: await parseFile(src, defaultExport),
          },
        ],
      ],
      pathToFileURL(watch).href,
    ),
  );
  const url = pathToFileURL(src).href;
  try {
    const mod = await import(url);
    assert.equal(mod.default, 71);
    assert.equal(mod.other(1), 2);
    assert.deepEqual(mod.price("a🙂"), [2, 3]);
    assert.equal(mod.file, url);
  } finally {
    hooks.deregister();
  }
  assert.equal((await import(url)).price("abc"), 3);
});
