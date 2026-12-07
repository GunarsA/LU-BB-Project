/**
 * Simulated Trusted Issuer List (models EU Trusted Lists / EBSI Trusted Issuers Registry
 * for the sealed-credential baseline comparison).
 */

export interface TrustedIssuerKeyRecord {
  issuerId: string;
  issuerName: string;
  countryCode: string;
  verificationMethod: string;
  publicKey: Uint8Array;
  validFromMs: number;
  validUntilMs: number;
  /** If set, the key was reported compromised / revoked at this epoch timestamp (ms). */
  compromisedAtMs?: number;
  /** If true, the issuer is suspended from new issuance. */
  suspended?: boolean;
}

export class TrustedIssuerList {
  private readonly records = new Map<string, TrustedIssuerKeyRecord>();

  register(record: TrustedIssuerKeyRecord): void {
    this.records.set(record.verificationMethod, { ...record });
  }

  get(verificationMethod: string): TrustedIssuerKeyRecord | undefined {
    return this.records.get(verificationMethod);
  }

  markCompromised(verificationMethod: string, compromisedAtMs: number): void {
    const rec = this.records.get(verificationMethod);
    if (!rec) throw new Error(`Unknown verificationMethod: ${verificationMethod}`);
    rec.compromisedAtMs = compromisedAtMs;
    rec.suspended = true;
  }

  markSuspended(verificationMethod: string): void {
    const rec = this.records.get(verificationMethod);
    if (!rec) throw new Error(`Unknown verificationMethod: ${verificationMethod}`);
    rec.suspended = true;
  }
}
