import { outcome } from "../outcomes.mjs";
import { ensure } from "../system.mjs";

// Fixed-width integers and length-prefixed UTF-8 keep calls out of compiler input.
function word(value) {
  const data = Buffer.alloc(4);
  data.writeUInt32LE(value);
  return data;
}

export function encode(rows, nonce) {
  const chunks = [nonce, word(rows.length)];
  for (const row of rows) {
    for (const item of row) {
      if (typeof item === "boolean") chunks.push(Buffer.from([Number(item)]));
      else if (typeof item === "number") {
        const data = Buffer.alloc(4);
        data.writeInt32LE(item);
        chunks.push(data);
      } else {
        const data = Buffer.from(item);
        chunks.push(word(data.length), data);
      }
    }
  }
  return Buffer.concat(chunks);
}

export function decode(bytes, count, type, nonce) {
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let offset = 0;
  function take(size) {
    const part = bytes.subarray(offset, offset + size);
    ensure(part.length === size, "truncated Rust observation output");
    offset += size;
    return part;
  }
  ensure(
    take(nonce.length).equals(nonce),
    "unexpected Rust observation output",
  );
  function scalar(kind) {
    switch (kind) {
      case "i64":
        return take(4).readInt32LE();
      case "bool": {
        const byte = take(1)[0];
        ensure(byte < 2, "invalid Rust boolean");
        return byte === 1;
      }
      case "str":
        return utf8.decode(take(take(4).readUInt32LE()));
      default:
        throw new Error("unknown Rust wire type");
    }
  }
  const shape = outcome(type);
  const values = Array.from({ length: count }, () => {
    if (!shape) return scalar(type);
    const tag = take(1)[0];
    ensure(tag <= 1, "unknown Rust outcome tag");
    if (shape.kind === "option") return tag ? scalar(shape.some) : null;
    return tag ? { err: scalar(shape.err) } : { ok: scalar(shape.ok) };
  });
  ensure(
    take(nonce.length).equals(nonce) && offset === bytes.length,
    "unexpected Rust observation output",
  );
  return values;
}
