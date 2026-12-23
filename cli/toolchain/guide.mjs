import { ensure, run } from "../system.mjs";

export function compilerGuide(topic = "overview") {
  ensure(
    /^[a-z][a-z0-9-]*$/.test(topic),
    "choose a topic from toolchain guide list",
  );
  const report = JSON.parse(
    run("blood", ["guide", topic, "--json"], { timeout: 15000 }).toString(
      "utf8",
    ),
  );
  if (topic === "list") {
    ensure(
      Array.isArray(report.topics) &&
        report.topics.length > 0 &&
        report.topics.every(
          (t) => typeof t.id === "string" && typeof t.summary === "string",
        ),
      "invalid compiler guide index",
    );
    return { status: "OK", mode: "compiler-guide", topics: report.topics };
  }
  ensure(
    (report.topic === topic ||
      (topic === "overview" && report.verbs && report.std_roots)) &&
      typeof report.text === "string" &&
      report.text.length,
    "missing compiler guide topic",
  );
  return { status: "OK", mode: "compiler-guide", topic, text: report.text };
}
