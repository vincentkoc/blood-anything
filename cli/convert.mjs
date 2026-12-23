import {
  prepare,
  load,
  bridgeFlags,
  record,
  captureFlag,
} from "./workspace.mjs";
import { freeze } from "./properties.mjs";
import { settings } from "./probes.mjs";
import { gate, probeFlags } from "./gate.mjs";

export const convertFlags = {
  types: bridgeFlags.types,
  cases: bridgeFlags.cases,
  "int-range": bridgeFlags["int-range"],
  port: bridgeFlags.port,
  "from-tests": captureFlag,
  tests: { type: "string", description: "Blood tests in namespace replay" },
  props: { type: "string", description: "Named scalar properties in JSON" },
  ...probeFlags,
};

export async function convert(args, flags = {}, batchInput) {
  const options = settings(flags);
  const { trace, report } = await prepare(args, flags, true, batchInput);
  const dir = args[2];
  await record(dir, trace);
  if (flags.props) {
    const frozen = await freeze(dir, load(dir).required_properties);
    if (frozen.status !== "FROZEN") return { ...report, ...frozen };
  }
  return { ...report, ...(await gate(dir, options)) };
}

const command = [
  "SOURCE FUNCTION NEW_DIR",
  "Translate, record and verify a trusted function",
  convertFlags,
  (args, flags) => convert(args, flags),
];
export const convertCommands = { convert: command, go: command };
