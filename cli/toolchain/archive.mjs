import { createHash } from "node:crypto";
import { createReadStream, lstatSync } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { ensure } from "../system.mjs";

async function remote(pin, request) {
  const response = await request(pin.url, {
    signal: AbortSignal.timeout(300000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Blood download failed with HTTP " + response.status);
  }
  return response.body;
}

// Verify the private copy that will be unpacked, including when it came from disk.
export async function stageArchive(pin, destination, archive, request = fetch) {
  const file = await open(destination, "wx", 0o600);
  try {
    if (archive !== undefined) {
      const stat = lstatSync(archive);
      ensure(
        stat.isFile() && stat.size === pin.bytes,
        "expected the exact Blood release archive size",
      );
    }
    const source =
      archive !== undefined
        ? createReadStream(archive)
        : await remote(pin, request);
    const hash = createHash("sha256");
    let size = 0;
    for await (const chunk of source) {
      size += chunk.byteLength;
      ensure(size <= pin.bytes, "Blood archive exceeds the pinned size");
      hash.update(chunk);
      await file.writeFile(chunk);
    }
    ensure(size === pin.bytes, "incomplete Blood archive");
    ensure(
      hash.digest("hex") === pin.sha256,
      "Blood archive checksum mismatch",
    );
  } catch (error) {
    await unlink(destination);
    throw error;
  } finally {
    await file.close();
  }
}
