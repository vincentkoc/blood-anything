// Blood 0.0.19's default Linux x86-64 test link can mix TLS and non-TLS
// references to its allocation counters. Use the same CPU for builds and tests.
export function compilerEnv(
  env = process.env,
  platform = process.platform,
  arch = process.arch,
) {
  if (platform === "linux" && arch === "x64" && !env.BLOOD_CPU)
    return { ...env, BLOOD_CPU: "generic" };
  return env;
}
