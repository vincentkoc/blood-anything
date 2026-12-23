import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root, ensure } from "../system.mjs";

export const topics = Object.freeze([
  "workflow",
  "semantics",
  "projects",
  "verification",
  "delivery",
  "apps",
]);

export function guide([topic = "workflow"]) {
  ensure(topics.includes(topic), "choose a guide: " + topics.join(", "));
  const path =
    topic === "workflow" ? "SKILL.md" : "references/" + topic + ".md";
  const content = readFileSync(
    join(root, "skills", "blood-anything", path),
    "utf8",
  );
  const result = { status: "OK", topic, topics, markdown: content };
  ensure(
    Buffer.byteLength(JSON.stringify(result)) <= 16384,
    "guide too long for one response",
  );
  return result;
}

export const guideCommands = {
  guide: [
    "[TOPIC]",
    "Read the bundled skill offline (" + topics.join(", ") + ")",
    {},
    guide,
  ],
};
