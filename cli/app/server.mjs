import { spawn } from "node:child_process";
import { ensure } from "../system.mjs";
import { portNumber, observeHttp } from "./http.mjs";

// A server owns its port. Consume exactly one decimal line, and only terminate
// the child created by this invocation. The original server stays untouched.
export async function serve(path, spec, cwd) {
  const child = spawn(path, [], { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const ready = Promise.withResolvers();
  const stop = new AbortController();
  let announced = false,
    closing = false;
  function fail(error) {
    if (closing) return;
    ready.reject(error);
    stop.abort(error);
  }
  const exited = new Promise((resolve) => {
    child.once("error", (error) => {
      fail(error);
      resolve();
    });
    child.once("exit", () => {
      fail(new Error("server exited during replay"));
      resolve();
    });
  });
  const timeout = setTimeout(
    () => fail(new Error("server did not announce a port within ten seconds")),
    10000,
  );
  let line = "";
  child.stderr.resume();
  child.stdout.on("data", (chunk) => {
    if (announced || line.length + chunk.length > 6) {
      fail(new Error("unexpected server stdout"));
      return;
    }
    line += chunk.toString("latin1");
    if (!line.includes("\n")) return;
    try {
      ensure(
        /^[1-9][0-9]{0,4}\n$/.test(line),
        "expected one decimal server port",
      );
      const port = portNumber(Number(line));
      ensure(
        port !== spec.port,
        "candidate port must differ from the original",
      );
      announced = true;
      ready.resolve(port);
    } catch (e) {
      fail(e);
    }
  });
  try {
    const port = await ready.promise;
    clearTimeout(timeout);
    const answers = await observeHttp(spec, port, stop.signal);
    stop.signal.throwIfAborted();
    ensure(
      child.exitCode === null && child.signalCode === null,
      "server exited during replay",
    );
    return answers;
  } catch (error) {
    if (stop.signal.aborted && error?.name === "AbortError")
      throw stop.signal.reason;
    throw error;
  } finally {
    clearTimeout(timeout);
    closing = true;
    if (child.pid && child.exitCode === null && child.signalCode === null)
      child.kill("SIGTERM");
    const force = setTimeout(() => {
      if (child.pid && child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
    }, 1500);
    await exited;
    clearTimeout(force);
    child.stdout.destroy();
    child.stderr.destroy();
  }
}
