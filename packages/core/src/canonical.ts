import canonicalizeModule from "canonicalize";
import { utf8ToBytes } from "./bytes";

const canonicalizeFn =
  typeof canonicalizeModule === "function"
    ? canonicalizeModule
    : (canonicalizeModule as unknown as { default: (input: unknown) => string | undefined })
        .default;

/**
 * Recursively NFC-normalizes all strings in a JSON-compatible value at issuance time,
 * while rejecting non-integer numbers (floats, NaN, Infinity) to avoid JCS number edge cases.
 */
export function normalizeForIssuance<T>(value: T): T {
  if (typeof value === "string") {
    return value.normalize("NFC") as T;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Only safe integers are permitted in credential payloads; got ${value}`);
    }
    return value;
  }
  if (value === null || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForIssuance(item)) as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k.normalize("NFC")] = normalizeForIssuance(v);
    }
    return out as T;
  }
  throw new Error(`Unsupported value type in credential payload: ${typeof value}`);
}

/**
 * Validates that a value contains only safe integers (no floats, NaN, Infinity).
 * Does NOT normalize Unicode strings — the verifier must hash exact received bytes
 * so any tampering (even NFD vs NFC alteration) is detected.
 */
export function assertCanonicalSafeNumbers(value: unknown, path = "$"): void {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Non-integer or unsafe number at ${path}: ${value}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertCanonicalSafeNumbers(v, `${path}[${i}]`));
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        assertCanonicalSafeNumbers(v, `${path}.${k}`);
      }
    }
  }
}

/**
 * Serializes a JSON-compatible object using RFC 8785 (JCS) without altering string normalization.
 */
export function canonicalizeJson(value: unknown): string {
  assertCanonicalSafeNumbers(value);
  const result = canonicalizeFn(value);
  if (result === undefined) {
    throw new Error("Failed to canonicalize value with RFC 8785 JCS");
  }
  return result;
}

/**
 * Returns the canonical RFC 8785 UTF-8 bytes of a JSON value.
 */
export function canonicalizeBytes(value: unknown): Uint8Array {
  return utf8ToBytes(canonicalizeJson(value));
}
