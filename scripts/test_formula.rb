# Run with brew ruby scripts/test_formula.rb BLOOD_ARCHIVE SOURCE_ARCHIVE
$LOAD_PATH.unshift(*Dir[File.join(HOMEBREW_LIBRARY_PATH, "vendor/bundle/ruby/*/gems/minitest-*/lib")])
require "formula_assertions"
require "formulary"
require "json"
require "tmpdir"
require "fileutils"
require "digest"

raise "expected Blood and stable source archives" unless ARGV.length == 2
compiler_archive, source_archive = ARGV.map { |arg| Pathname(arg).realpath }
ENV["PATH"] = "#{HOMEBREW_PREFIX}/opt/node/bin:#{ENV.fetch("PATH")}"
repo = Pathname(__dir__).parent
[:stable, :head].each do |spec|
  Dir.mktmpdir("blood-formula-") do |base|
    sandbox = Pathname(base)
    path = repo/"Formula/blood-anything.rb"
    formula = Formulary.from_contents("blood-anything", path, path.read, spec)
    raise "unexpected formula" unless formula.name == "blood-anything"
    source = sandbox/"source"
    source.mkpath
    if spec == :stable
      expected = formula.stable.checksum.hexdigest
      raise "stable source checksum mismatch" unless Digest::SHA256.file(source_archive).hexdigest == expected
      system "tar", "-xzf", source_archive.to_s, "--strip-components=1", "-C", source.to_s, exception: true
      metadata = JSON.parse((source/"package.json").read)
      raise "stable package identity mismatch" unless metadata.fetch("name") == "@vincentkoc/blood-anything" && metadata.fetch("version") == formula.version.to_s
    else
      %w[package.json package-lock.json README.md LICENSE CHANGELOG.md bin cli skills examples docs blood_anything].each do |name|
        FileUtils.cp_r(repo/name, source)
      end
    end
    # Supply the compiler archive to Homebrew's verifier without touching its cache.
    release = formula.resource("blood")
    cache_prefix = sandbox/"test-cache"
    release.downloader.define_singleton_method(:cache_prefix) { cache_prefix }
    archive = Pathname("#{cache_prefix}--#{File.basename(release.url)}")
    FileUtils.cp(compiler_archive, archive)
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
    puts "Passed isolated #{spec} Homebrew installation and formula test"
  end
end
