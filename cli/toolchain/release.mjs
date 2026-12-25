import { ensure } from "../system.mjs";

// Names, exact byte counts and SHA-256 values from the v0.0.19 release assets.
export const version = "0.0.19";
export const supportedVersions = [version, "0.0.20", "0.0.21", "0.0.22"];
export const compilerRequirement =
  "Blood " +
  new Intl.ListFormat("en", { type: "disjunction" }).format(supportedVersions);

export function supportsCompiler(banner) {
  return supportedVersions.includes(/^blood (\S+)/.exec(banner)?.[1]);
}

const assets = {
  "darwin-arm64": [
    "macos-arm64",
    121604720,
    "7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128",
  ],
  "linux-arm64": [
    "linux-arm64",
    122922046,
    "248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90",
  ],
  "linux-x64": [
    "linux-x86_64",
    125343511,
    "1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8",
  ],
};

export function release(platform = process.platform, arch = process.arch) {
  const key = platform + "-" + arch;
  ensure(
    Object.hasOwn(assets, key),
    "no pinned Blood " +
      version +
      " archive for " +
      key +
      ". Install a compatible compiler manually or use a supported host.",
  );
  const [target, bytes, sha256] = assets[key];
  const filename = "blood-" + version + "-" + target + ".tar.gz";
  return {
    version,
    target,
    filename,
    bytes,
    sha256,
    url:
      "https://github.com/anomalyco/blood/releases/download/v" +
      version +
      "/" +
      filename,
  };
}
