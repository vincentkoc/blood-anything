# Run with brew ruby scripts/test_formula.rb "$(command -v blood)"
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
  %w[package.json package-lock.json bin cli skills examples docs blood_anything].each do |name|
    FileUtils.cp_r(repo/name, source)
  end
  path = repo/"Formula/blood-anything.rb"
  formula = Formulary.from_contents("blood-anything", path, path.read, :head)
  raise "unexpected formula" unless formula.name == "blood-anything"
  formula.define_singleton_method(:prefix) { |*| sandbox/"stage" }
  formula.define_singleton_method(:testpath) { sandbox/"test" }
  formula.testpath.mkpath
  formula.extend Homebrew::Assertions
  Dir.chdir(source) { formula.install }
  Dir.chdir(formula.testpath) { formula.test }
  # brew ruby can filter the toolchain directory out of PATH.
  compiler = Pathname(ARGV.fetch(0)).realpath
  ENV["PATH"] = "#{compiler.dirname}:#{ENV.fetch("PATH")}"
  system "node", (repo/"scripts/smoke_node.mjs").to_s, (formula.bin/"blood-anything").to_s, exception: true
end
puts "Passed isolated Homebrew installation and formula test"
