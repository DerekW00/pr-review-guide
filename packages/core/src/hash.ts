import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { ContentHash } from "./types.js";

export function contentHash(
  path: string,
  added: readonly string[],
  removed: readonly string[],
): ContentHash {
  const input = [
    path,
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
  ].join("\n");
  return bytesToHex(sha256(utf8ToBytes(input))).slice(0, 16) as ContentHash;
}
