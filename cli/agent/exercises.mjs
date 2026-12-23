import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newDirectory, root, write, ensure } from "../system.mjs";
import { setup } from "../setup.mjs";
import { grade } from "./grade.mjs";
import { convert } from "../convert.mjs";

function sample(path) {
  return readFileSync(join(root, "examples", path), "utf8");
}

export function tasks() {
  return {
    unicode: {
      source: "label.mts",
      name: "accepts",
      files: {
        "label.mts":
          "export function accepts(label: string): boolean { return label.length >= 3; }\n",
        "cases.json": '[[""],["no"],["yes"],["okay"]]\n',
      },
      description:
        "Port accepts in label.mts. Check the source runtime's length convention, including supplementary characters.",
    },
    repair: {
      source: "pricing.py",
      name: "shipping",
      files: {
        "pricing.py": sample("pricing.py"),
        "cases.json": sample("cases.json"),
        "properties.json": sample("properties.json"),
      },
      description:
        "Repair the failing port of shipping in pricing.py. Keep the recorded answers, the counterexample and every property. Recheck the failing seed and use another seed.",
    },
    inventory: {
      source: "reserve.rs",
      name: "reserve",
      files: {
        "reserve.rs": sample("rust/inventory/reserve.rs"),
        "cases.json": sample("rust/inventory/cases.json"),
        "tests.blood": sample("rust/inventory/tests.blood"),
        "properties.json": sample("rust/inventory/rules.json"),
      },
      description:
        "Port reserve in reserve.rs. Preserve which error wins when stock and quantity are both invalid. Verify exact remaining units for priority and standard orders. Keep all tests and properties unchanged.",
    },
    rust: {
      source: "quote.rs",
      name: "quote",
      files: {
        "quote.rs": sample("rust/quote.rs"),
        "cases.json": sample("rust/cases.json"),
        "tests.blood": sample("rust/tests.blood"),
        "properties.json": sample("rust/properties.json"),
      },
      description:
        "Port quote in quote.rs. Keep its string and weight boundaries. Use tests.blood and properties.json unchanged.",
    },
  };
}
export function exerciseTask(id) {
  const catalog = tasks();
  ensure(Object.hasOwn(catalog, id), "unknown exercise. Run exercise list");
  return catalog[id];
}
export function instructions(task) {
  return (
    "# Blood migration exercise\n\nUse $blood-anything. " +
    task.description +
    "\n\nUse all of cases.json and the workspace port/. Keep the full input domain. Use at least 50 probes per group. Leave a passing gate. Do not change source files, fixtures or caller routing. Report results and remaining uncertainty.\n"
  );
}
export async function startExercise(id, directory) {
  const task = exerciseTask(id);
  newDirectory(directory);
  for (const [file, content] of Object.entries(task.files))
    write(join(directory, file), content);
  write(join(directory, "TASK.md"), instructions(task));
  setup([directory]);
  if (id === "repair") {
    const result = await convert(
      [join(directory, task.source), task.name, join(directory, "port")],
      {
        cases: join(directory, "cases.json"),
        port: join(root, "examples", "wrong.blood"),
        props: join(directory, "properties.json"),
        seed: 42,
        count: 50,
      },
    );
    ensure(
      result.status === "FAIL" && result.first_mismatch?.args[0] === 5000,
      "could not reproduce the exercise failure",
    );
  }
  return { status: "READY", exercise: id, directory, task: instructions(task) };
}
export async function exercise([action, id, directory]) {
  if (action === "list" && !id)
    return {
      status: "OK",
      tasks: Object.entries(tasks()).map(([id, task]) => ({
        id,
        description: task.description,
      })),
    };
  if (action === "grade" && id && directory)
    return grade(id, exerciseTask(id), directory);
  ensure(
    action === "start" && id && directory,
    "use exercise list, exercise start TASK NEW_DIR or exercise grade TASK DIR",
  );
  return startExercise(id, directory);
}

export const exerciseCommands = {
  exercise: [
    "ACTION [TASK] [DIR]",
    "List, start or grade a trusted local skill exercise",
    {},
    exercise,
  ],
};
