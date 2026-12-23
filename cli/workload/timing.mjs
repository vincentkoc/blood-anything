import { ensure } from "../system.mjs";

// Include synchronous callees in each duration. No arguments or answers are retained.
export function timer(entries, now = () => process.hrtime.bigint()) {
  const totals = entries.map(() => ({ calls: 0, nanos: 0n }));
  const start = now();
  return {
    wrap(original, key) {
      const row = totals[key];
      ensure(row, "unknown workload counter");
      return new Proxy(original, {
        apply(fn, self, args) {
          const before = now();
          try {
            return Reflect.apply(fn, self, args);
          } finally {
            row.nanos += now() - before;
            row.calls++;
          }
        },
      });
    },
    finish() {
      const elapsed = Number(now() - start) / 1e9;
      const observed = [];
      for (const [i, { calls, nanos }] of totals.entries()) {
        if (!calls) continue;
        const { file, line, name } = entries[i];
        observed.push([file, line, name, calls, Number(nanos) / 1e9]);
      }
      return [elapsed, observed];
    },
  };
}
