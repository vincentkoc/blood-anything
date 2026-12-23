class BloodAnything < Formula
  desc "Convert code to Blood and check native behavior against the original"
  homepage "https://github.com/vincentkoc/blood-anything"
  head "https://github.com/vincentkoc/blood-anything.git", branch: "main"

  depends_on "node"

  def install
    system "npm", "ci", "--ignore-scripts", "--omit=dev", "--no-fund", "--no-audit"
    libexec.install "package.json", "node_modules", "bin", "cli", "skills", "examples", "docs"
    (libexec/"blood_anything").install "blood_anything/drivers", "blood_anything/binding.mjs"
    bin.install_symlink libexec/"bin/blood-anything.mjs" => "blood-anything"
  end

  def caveats
    <<~EOS
      Analysis works offline with the bundled parsers.
      To build and verify a port, install Blood 0.0.19 with its std-store
      and Clang 16 or later. Run blood-anything doctor to check your tools.
    EOS
  end

  test do
    (testpath/"cost.mts").write "export function fee(n: number): number { return n; }\n"
    output = shell_output("#{bin}/blood-anything analyze cost.mts --json")
    assert_equal "fee", JSON.parse(output).fetch("candidates").first.fetch("name")
    system bin/"blood-anything", "bridge", "cost.mts", "fee", "work", "--draft"
    system bin/"blood-anything", "record", "work"
    assert_equal [0, 1, -1, 10], JSON.parse((testpath/"work/record.json").read).fetch("expected")
  end
end
