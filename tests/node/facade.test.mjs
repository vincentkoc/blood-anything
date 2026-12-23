import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseFile } from "../../cli/syntax.mjs";
import { defaultExport, facadeHooks } from "../../cli/workload/facade.mjs";
import { project } from "./fixture.mjs";

for (const linked of [false, true])
  test(`the temporary facade preserves exports and the real source URL through ${linked ? "a symlink" : "a direct path"}`, async (t) => {
    const { src, base } = project(
      t,
      "export default 71; export const file=import.meta.url; export const price=(s:string)=>s.length; export function other(n:number){return n+1}",
      "fees #2.mts",
    );
    let selected = src;
    if (linked) {
      const alias = join(base, "linked");
      symlinkSync(realpathSync(base), alias, "dir");
      selected = join(alias, basename(src));
    }
    const watch = join(base, "observe.mjs");
    writeFileSync(watch, "export const wrap=(fn,key)=>x=>[key,fn(x)]");
    const subject = {
      names: [{ name: "price", key: 2 }],
      hasDefault: await parseFile(selected, defaultExport),
    };
    const observer = pathToFileURL(watch).href;
    const hooks = registerHooks(facadeHooks([[selected, subject]], observer));
    const url = pathToFileURL(selected).href;
    try {
      const mod = await import(url);
      assert.equal(mod.default, 71);
      assert.equal(mod.other(1), 2);
      assert.deepEqual(mod.price("a🙂"), [2, 3]);
      assert.equal(mod.file, pathToFileURL(realpathSync(src)).href);
      for (const suffix of ["?another", "#another"])
        await assert.rejects(
          import(url + suffix),
          /multiple module identities/,
        );
    } finally {
      hooks.deregister();
    }
    const original = await import(url);
    assert.equal(original.price("abc"), 3);
    assert.equal(original.file, pathToFileURL(realpathSync(src)).href);
    assert.throws(
      () =>
        facadeHooks(
          [
            [selected, subject],
            [realpathSync(src), subject],
          ],
          observer,
        ),
      /same source more than once/,
    );
  });
