# frozen_string_literal: true

# Keep the verified compiler and its standard library local to this command.
class BloodAnything < Formula
  desc "Convert code to Blood and check native behavior against the original"
  homepage "https://github.com/vincentkoc/blood-anything"
  url "https://github.com/vincentkoc/blood-anything/releases/download/v0.1.0/blood-anything-0.1.0-source.tar.gz"
  version "0.1.0"
  sha256 "656867a1f171d0f8dbca538b4716a3e4ca388a12adedb9f1726fbdecfa2dc8cc"
  license "MIT"
  head "https://github.com/vincentkoc/blood-anything.git", branch: "main"

  depends_on "node"

  on_macos do
    depends_on arch: :arm64
    depends_on macos: :sequoia

    resource "blood" do
      url "https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-macos-arm64.tar.gz"
      sha256 "7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128"
    end
  end

  on_linux do
    depends_on "llvm"

    on_arm do
      resource "blood" do
        url "https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-linux-arm64.tar.gz"
        sha256 "248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90"
      end
    end

    on_intel do
      resource "blood" do
        url "https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-linux-x86_64.tar.gz"
        sha256 "1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8"
      end
    end
  end

  def install
    system "npm", "ci", "--ignore-scripts", "--omit=dev", "--no-fund", "--no-audit"
    libexec.install "package.json", "README.md", "LICENSE", "CHANGELOG.md", "node_modules", "bin", "cli", "skills", "examples", "docs"
    (libexec/"blood_anything").install "blood_anything/drivers", "blood_anything/binding.mjs"
    resource("blood").stage(libexec/"toolchain")
    paths = [libexec/"toolchain", HOMEBREW_PREFIX/"opt/node/bin"]
    paths << (HOMEBREW_PREFIX/"opt/llvm/bin") if OS.linux?
    (bin/"blood-anything").write_env_script libexec/"bin/blood-anything.mjs", PATH: (paths << "$PATH").join(":")
  end

  def caveats
    <<~EOS
      Analysis works offline with the bundled parsers.
      Blood 0.0.19 is private to this CLI. Run blood-anything doctor --build
      to check compilation, native tests and execution.
    EOS
  end

  test do
    report = JSON.parse(shell_output("#{bin}/blood-anything doctor --build --language typescript --json"))
    assert_equal 1, report.dig("checks", "native", "tests")
    assert_equal 2, report.dig("checks", "native", "matched")
    assert_equal 3, report.dig("checks", "source", "matched")
    (testpath/"cost.mts").write "export function fee(n: number): number { return n; }\n"
    output = shell_output("#{bin}/blood-anything analyze cost.mts --json")
    assert_equal "fee", JSON.parse(output).fetch("candidates").first.fetch("name")
    system bin/"blood-anything", "bridge", "cost.mts", "fee", "work", "--draft"
    system bin/"blood-anything", "record", "work"
    assert_equal [0, 1, -1, 10], JSON.parse((testpath/"work/record.json").read).fetch("expected")
  end
end
