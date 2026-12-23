import { ensure } from "./system.mjs";

// Edges point from a file to its dependencies. Collapse cycles before assigning
// a depth so a mutually recursive group never gets split across steps.
export function order(edges) {
  const names = [...edges.keys()].sort();
  const reverse = new Map(names.map((n) => [n, []]));
  const children = new Map();
  for (const name of names) {
    const deps = [...new Set(edges.get(name))].sort();
    children.set(name, deps);
    for (const dep of deps) {
      ensure(edges.has(dep), "unknown dependency: " + dep);
      reverse.get(dep).push(name);
    }
  }
  const seen = new Set(),
    done = [];
  for (const start of names) {
    if (seen.has(start)) continue;
    const todo = [[start, 0]];
    seen.add(start);
    while (todo.length) {
      const frame = todo.at(-1);
      const deps = children.get(frame[0]);
      if (frame[1] === deps.length) {
        done.push(frame[0]);
        todo.pop();
      } else {
        const child = deps[frame[1]++];
        if (!seen.has(child)) {
          seen.add(child);
          todo.push([child, 0]);
        }
      }
    }
  }
  const groups = [],
    owner = new Map();
  for (const name of done.reverse()) {
    if (owner.has(name)) continue;
    const members = [],
      todo = [name];
    owner.set(name, groups.length);
    while (todo.length) {
      const n = todo.pop();
      members.push(n);
      for (const next of reverse.get(n)) {
        if (!owner.has(next)) {
          owner.set(next, groups.length);
          todo.push(next);
        }
      }
    }
    groups.push(members.sort());
  }
  const depths = new Map(),
    steps = [];
  // The second pass produced components in importer-first order.
  for (let i = groups.length - 1; i >= 0; i--) {
    const members = groups[i];
    let depth = 0;
    const dependencies = new Set();
    for (const n of members) {
      for (const dep of children.get(n)) {
        const id = owner.get(dep);
        if (id !== i) {
          dependencies.add(dep);
          depth = Math.max(depth, depths.get(id) + 1);
        }
      }
    }
    depths.set(i, depth);
    steps.push({
      wave: depth + 1,
      files: members,
      cycle:
        members.length > 1 || children.get(members[0]).includes(members[0]),
      dependencies: [...dependencies].sort(),
    });
  }
  return steps.sort(
    (a, b) =>
      a.wave - b.wave ||
      (a.files[0] < b.files[0] ? -1 : a.files[0] > b.files[0] ? 1 : 0),
  );
}
