# Run with brew ruby scripts/test_formula.rb /path/to/verified-blood.tar.gz
$LOAD_PATH.unshift(*Dir[File.join(HOMEBREW_LIBRARY_PATH, "vendor/bundle/ruby/*/gems/minitest-*/lib")])
require "formula_assertions"
require "formulary"
require "json"
require "tmpdir"
require "fileutils"

ENV["PATH"] = "#{HOMEBREW_PREFIX}/opt/node/bin:#{ENV.fetch("PATH")}"
repo = Pathname(__dir__).parent
Dir.mktmpdir("blood-formula-") do |base|
  sandbox = Pathname(base)
  source = sandbox/"source"
  source.mkpath
  %w[package.json package-lock.json README.md LICENSE CHANGELOG.md bin cli skills examples docs blood_anything].each do |name|
    FileUtils.cp_r(repo/name, source)
  end
  path = repo/"Formula/blood-anything.rb"
  formula = Formulary.from_contents("blood-anything", path, path.read, :head)
  raise "unexpected formula" unless formula.name == "blood-anything"
  # Supply a local copy to the real resource verifier and extractor without touching the brew cache.
  release = formula.resource("blood")
  cache_prefix = sandbox/"test-cache"
  release.downloader.define_singleton_method(:cache_prefix) { cache_prefix }
  archive = Pathname("#{cache_prefix}--#{File.basename(release.url)}")
  FileUtils.cp(Pathname(ARGV.fetch(0)).realpath, archive)
  raise "local archive unavailable" unless release.downloaded? && release.cached_download == archive

  formula.define_singleton_method(:prefix) { |*| sandbox/"stage" }
  formula.define_singleton_method(:testpath) { sandbox/"test" }
  formula.testpath.mkpath
  formula.extend Homebrew::Assertions
  Dir.chdir(source) { formula.install }
  Dir.chdir(formula.testpath) { formula.test }
  raise "missing package license" unless (formula.libexec/"LICENSE").read == (repo/"LICENSE").read
  raise "compiler exposed globally" if (formula.bin/"blood").exist?
  raise "missing standard library" unless (formula.libexec/"toolchain/std-store/sysroot.k2").file?
  system "node", (repo/"scripts/check_guides.mjs").to_s, formula.libexec.to_s, exception: true
  system "node", (repo/"scripts/smoke_node.mjs").to_s, (formula.bin/"blood-anything").to_s, exception: true
end
puts "Passed isolated Homebrew installation and formula test"
