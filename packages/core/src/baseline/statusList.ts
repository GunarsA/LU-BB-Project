import { gunzipSync, gzipSync } from "fflate";
import { base64urlnopad } from "@scure/base";
import {
  signEddsaJcs2022,
  verifyEddsaJcs2022,
  type DataIntegrityProof,
  type Ed25519KeyPair,
} from "./eddsaJcs2022";

/**
 * W3C Bitstring Status List v1.0 minimum length = 131,072 entries (16,384 raw bytes)
 * to preserve herd privacy.
 */
export const MIN_BITSTRING_ENTRIES = 131_072;

export interface BitstringStatusListEntry {
  id: string;
  type: "BitstringStatusListEntry";
  statusPurpose: "revocation";
  statusListIndex: string;
  statusListCredential: string;
}

export interface BitstringStatusListCredential {
  "@context": ["https://www.w3.org/ns/credentials/v2"];
  id: string;
  type: ["VerifiableCredential", "BitstringStatusListCredential"];
  issuer: string;
  validFrom: string;
  credentialSubject: {
    id: string;
    type: "BitstringStatusList";
    statusPurpose: "revocation";
    encodedList: string;
  };
  proof: DataIntegrityProof;
}

/**
 * Encodes a raw bitstring into W3C Bitstring Status List v1.0 format:
 *   multibase 'u' (base64url without padding) of gzip(rawBitstring)
 */
export function encodeBitstring(rawBytes: Uint8Array): string {
  const compressed = gzipSync(rawBytes, { level: 9 });
  return `u${base64urlnopad.encode(compressed)}`;
}

export function decodeBitstring(encodedList: string): Uint8Array {
  if (!encodedList.startsWith("u")) {
    throw new Error("Expected multibase base64url ('u' prefix) for BitstringStatusList");
  }
  const compressed = base64urlnopad.decode(encodedList.slice(1));
  return gunzipSync(compressed);
}

/**
 * Checks whether bit at `index` (MSB-first per W3C Bitstring Status List v1.0) is set.
 */
export function isBitSet(rawBytes: Uint8Array, index: number): boolean {
  const byteIndex = Math.floor(index / 8);
  const bitOffset = 7 - (index % 8);
  const byte = rawBytes[byteIndex];
  if (byte === undefined) {
    throw new Error(`Status list index ${index} out of bounds`);
  }
  return ((byte >> bitOffset) & 1) === 1;
}

export function setBit(rawBytes: Uint8Array, index: number, value: boolean): void {
  const byteIndex = Math.floor(index / 8);
  const bitOffset = 7 - (index % 8);
  const current = rawBytes[byteIndex];
  if (current === undefined) {
    throw new Error(`Status list index ${index} out of bounds`);
  }
  rawBytes[byteIndex] = value ? current | (1 << bitOffset) : current & ~(1 << bitOffset);
}

/**
 * In-memory issuer revocation status-list service (models a hosted HTTPS endpoint
 * serving signed W3C Bitstring Status List v1.0 credentials, with an offline toggle).
 */
export class BitstringStatusListService {
  readonly listUrl: string;
  private readonly rawBytes: Uint8Array;
  private readonly issuerId: string;
  private readonly keyPair: Ed25519KeyPair;
  private cachedCredential: BitstringStatusListCredential;
  public online = true;

  constructor(params: {
    listUrl: string;
    issuerId: string;
    keyPair: Ed25519KeyPair;
    capacity?: number;
    validFrom?: string;
  }) {
    const capacity = Math.max(params.capacity ?? MIN_BITSTRING_ENTRIES, MIN_BITSTRING_ENTRIES);
    this.listUrl = params.listUrl;
    this.issuerId = params.issuerId;
    this.keyPair = params.keyPair;
    this.rawBytes = new Uint8Array(Math.ceil(capacity / 8));
    this.cachedCredential = this.buildSignedList(params.validFrom ?? "2026-06-20T00:00:00Z");
  }

  createEntry(index: number): BitstringStatusListEntry {
    return {
      id: `${this.listUrl}#${index}`,
      type: "BitstringStatusListEntry",
      statusPurpose: "revocation",
      statusListIndex: String(index),
      statusListCredential: this.listUrl,
    };
  }

  revoke(index: number, updatedAt = new Date().toISOString()): void {
    setBit(this.rawBytes, index, true);
    this.cachedCredential = this.buildSignedList(updatedAt);
  }

  fetchStatusList(): BitstringStatusListCredential {
    if (!this.online) {
      throw new Error(`Status list endpoint offline: ${this.listUrl}`);
    }
    return this.cachedCredential;
  }

  private buildSignedList(validFrom: string): BitstringStatusListCredential {
    const unsigned = {
      "@context": ["https://www.w3.org/ns/credentials/v2"] as ["https://www.w3.org/ns/credentials/v2"],
      id: this.listUrl,
      type: ["VerifiableCredential", "BitstringStatusListCredential"] as [
        "VerifiableCredential",
        "BitstringStatusListCredential",
      ],
      issuer: this.issuerId,
      validFrom,
      credentialSubject: {
        id: `${this.listUrl}#list`,
        type: "BitstringStatusList" as const,
        statusPurpose: "revocation" as const,
        encodedList: encodeBitstring(this.rawBytes),
      },
    };

    return signEddsaJcs2022(unsigned, {
      privateKey: this.keyPair.privateKey,
      verificationMethod: this.keyPair.verificationMethod,
      created: validFrom,
    }) as BitstringStatusListCredential;
  }
}

export function verifyAndCheckStatusList(
  statusListCred: BitstringStatusListCredential,
  index: number,
  issuerPublicKey: Uint8Array,
): { signatureValid: boolean; revoked: boolean } {
  const sigOk = verifyEddsaJcs2022(
    statusListCred as unknown as Record<string, unknown> & { proof?: DataIntegrityProof },
    issuerPublicKey,
  );
  if (!sigOk) {
    return { signatureValid: false, revoked: false };
  }
  const raw = decodeBitstring(statusListCred.credentialSubject.encodedList);
  return { signatureValid: true, revoked: isBitSet(raw, index) };
}
