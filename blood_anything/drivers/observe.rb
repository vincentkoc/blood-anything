require "json"
source, name, rows, token = JSON.parse(STDIN.read)
load source
fn = method(name)
unless fn.source_location && File.realpath(fn.source_location.first) == source &&
       fn.parameters.all? { |kind, _| kind == :req }
  raise "expected a top-level method with required positional parameters"
end
values = rows.map do |args|
  before = args.map { |v| v.is_a?(String) ? v.dup : v }
  result = fn.call(*args)
  raise "input mutation" unless args == before
  unless [String, Integer, TrueClass, FalseClass].include?(result.class)
    raise "expected a portable scalar result"
  end
  result.is_a?(String) ? result.dup : result
end
STDOUT.write(token + JSON.generate(values) + token)
