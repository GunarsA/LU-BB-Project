import { ed25519 } from "@noble/curves/ed25519";
import { base58 } from "@scure/base";
import { bytesToHex, type Hex32 } from "../bytes";
import { canonicalizeBytes } from "../canonical";
import { sha256Bytes } from "../hash";
import { generateEd25519KeyPair, type Ed25519KeyPair } from "./eddsaJcs2022";

/**
 * Simulated Trusted Timestamping Authority (TSA), analogous to RFC 3161 / eIDAS
 * qualified electronic timestamps used for long-term signature validation (JAdES-LTA / PAdES-LTA).
 *
 * Included as a fair stretch baseline variant: shows that a trusted timestamp can prove a
 * signed credential existed *before* an issuer key compromise without running a blockchain,
 * trading decentralized ledger operation for reliance on a centralized TSA + status server.
 */

export interface TrustedTimestampToken {
  type: "TrustedTimestampToken2026";
  tsaId: string;
  verificationMethod: string;
  timestamp: string;
  digestAlgorithm: "sha-256";
  digestHex: Hex32;
  signatureValue: string;
}

export class TrustedTimestampAuthority {
  readonly tsaId: string;
  readonly keyPair: Ed25519KeyPair;

  constructor(tsaId = "urn:tsa:eu-qualified-demo-1", privateKeySeed?: Uint8Array) {
    this.tsaId = tsaId;
    this.keyPair = generateEd25519KeyPair(tsaId, privateKeySeed);
  }

  /**
   * Signs a timestamp assertion binding `signedCredential`'s SHA-256 digest to `timestampIso`.
   */
  issueTimestamp(signedCredential: Record<string, unknown>, timestampIso: string): TrustedTimestampToken {
    const digestHex = bytesToHex(sha256Bytes(canonicalizeBytes(signedCredential)));
    const payload = {
      type: "TrustedTimestampToken2026" as const,
      tsaId: this.tsaId,
      verificationMethod: this.keyPair.verificationMethod,
      timestamp: timestampIso,
      digestAlgorithm: "sha-256" as const,
      digestHex,
    };
    const msg = sha256Bytes(canonicalizeBytes(payload));
    const sig = ed25519.sign(msg, this.keyPair.privateKey);
    return {
      ...payload,
      signatureValue: `z${base58.encode(sig)}`,
    };
  }

  verifyTimestamp(
    signedCredential: Record<string, unknown>,
    token: TrustedTimestampToken,
  ): { valid: boolean; timestampMs: number } {
    if (
      token.tsaId !== this.tsaId ||
      token.verificationMethod !== this.keyPair.verificationMethod ||
      !token.signatureValue.startsWith("z")
    ) {
      return { valid: false, timestampMs: 0 };
    }

    const expectedDigest = bytesToHex(sha256Bytes(canonicalizeBytes(signedCredential)));
    if (token.digestHex !== expectedDigest) {
      return { valid: false, timestampMs: 0 };
    }

    try {
      const sig = base58.decode(token.signatureValue.slice(1));
      if (sig.length !== 64) return { valid: false, timestampMs: 0 };
      const { signatureValue: _sv, ...payload } = token;
      const msg = sha256Bytes(canonicalizeBytes(payload));
      const ok = ed25519.verify(sig, msg, this.keyPair.publicKey);
      return { valid: ok, timestampMs: ok ? Date.parse(token.timestamp) : 0 };
    } catch {
      return { valid: false, timestampMs: 0 };
    }
  }
}
