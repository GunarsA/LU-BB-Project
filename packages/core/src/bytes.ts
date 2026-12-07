/**
 * Byte and hex encoding helpers.
 * All Merkle ordering comparisons MUST operate on unsigned bytes, never hex strings.
 */

export type Hex32 = `0x${string}`;

const HEX_RE = /^0x[0-9a-fA-F]*$/;

export function bytesToHex(bytes: Uint8Array): `0x${string}` {
  let out = "0x";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out as `0x${string}`;
}

export function hexToBytes(hex: string): Uint8Array {
  if (!HEX_RE.test(hex) || hex.length % 2 !== 0) {
    throw new Error(`Invalid even-length 0x-prefixed hex string: ${hex}`);
  }
  const len = (hex.length - 2) / 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  }
  return out;
}

export function hexToBytes32(hex: string): Uint8Array {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 32) {
    throw new Error(`Expected 32-byte hex value, got ${bytes.length} bytes`);
  }
  return bytes;
}

export function normalizeHex32(hex: string): Hex32 {
  return bytesToHex(hexToBytes32(hex));
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const arr of arrays) total += arr.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

/**
 * Unsigned big-endian byte comparison.
 * Matches Solidity `bytes32` `<` / `<=` / `>` comparisons identically.
 */
export function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = a[i]! - b[i]!;
    if (diff !== 0) return diff;
  }
  return a.length - b.length;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function utf8ToBytes(str: string): Uint8Array {
  return utf8Encoder.encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes);
}
