# Run with brew ruby scripts/test_formula.rb BLOOD_ARCHIVE NODE_BIN
require "open3"

abort "usage: test_formula.rb BLOOD_ARCHIVE|--check-tools NODE_BIN" unless ARGV.length == 2
node_bin = Pathname(ARGV.fetch(1)).expand_path
abort "Node bin directory does not exist" unless node_bin.directory?
node_bin = node_bin.realpath
abort "Node bin directory contains a PATH separator" if node_bin.to_s.include?(File::PATH_SEPARATOR)
%w[node npm].each do |name|
  tool = node_bin/name
  abort "Node bin directory must contain executable #{name}" unless tool.file? && tool.executable?
end
ENV["PATH"] = [node_bin, ENV.fetch("PATH")].join(File::PATH_SEPARATOR)
node_version, _, node_status = Open3.capture3((node_bin/"node").to_s, "--version")
major = node_version.strip[/\Av(\d+)\./, 1]&.to_i
abort "Node 24 or newer is required by the formula harness" unless node_status.success? && major && major >= 24
npm_version, _, npm_status = Open3.capture3((node_bin/"npm").to_s, "--version")
abort "npm failed its version check" unless npm_status.success?

$LOAD_PATH.unshift(*Dir[File.join(HOMEBREW_LIBRARY_PATH, "vendor/bundle/ruby/*/gems/minitest-*/lib")])
require "formula_assertions"
require "formulary"
require "json"
require "tmpdir"
require "fileutils"

puts "Checked Node #{node_version.strip} and npm #{npm_version.strip}"
exit if ARGV.first == "--check-tools"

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
