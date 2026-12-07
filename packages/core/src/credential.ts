import { bytesToHex, type Hex32 } from "./bytes";
import { normalizeForIssuance } from "./canonical";
import {
  credentialPayloadSchema,
  formatIssuerUrn,
  VC_CONTEXT_V2,
  type Achievement,
  type CredentialPayload,
} from "./schema";

export type RandomBytesFn = (length: number) => Uint8Array;

/**
 * Cryptographically secure 256-bit salt generator using Web Crypto (browser & Node 22).
 */
export function generateSalt(rng: RandomBytesFn = defaultCryptoRandomBytes): Hex32 {
  const bytes = rng(32);
  if (bytes.length !== 32) {
    throw new Error(`Salt generator must return 32 bytes, got ${bytes.length}`);
  }
  return bytesToHex(bytes);
}

export function defaultCryptoRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function createDeterministicUuid(rng: RandomBytesFn): string {
  const b = rng(16);
  b[6] = (b[6]! & 0x0f) | 0x40; // UUID v4
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface CreateCredentialInput {
  id?: string;
  chainId: number;
  registry: string;
  institutionId: number;
  institutionName: string;
  recipientName: string;
  achievement: Achievement;
  validFrom: string;
  syntheticData?: boolean;
  rng?: RandomBytesFn;
}

/**
 * Builds an NFC-normalized, validated W3C VC v2.0-aligned credential payload (unsigned).
 * Strips/forbids personal identity codes and validates safe integer fields.
 */
export function createCredential(input: CreateCredentialInput): CredentialPayload {
  const rng = input.rng ?? defaultCryptoRandomBytes;
  const raw: CredentialPayload = {
    "@context": [VC_CONTEXT_V2],
    id: input.id ?? createDeterministicUuid(rng),
    type: ["VerifiableCredential", "AcademicDiplomaCredential"],
    issuer: {
      id: formatIssuerUrn(input.chainId, input.registry, input.institutionId),
      name: input.institutionName,
    },
    validFrom: input.validFrom,
    credentialSubject: {
      name: input.recipientName,
      achievement: input.achievement,
    },
    ...(input.syntheticData !== undefined ? { syntheticData: input.syntheticData } : {}),
  };

  const normalized = normalizeForIssuance(raw);
  return credentialPayloadSchema.parse(normalized);
}
