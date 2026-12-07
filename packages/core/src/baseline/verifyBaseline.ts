import type { CredentialPayload } from "../schema";
import {
  signEddsaJcs2022,
  verifyEddsaJcs2022,
  type DataIntegrityProof,
  type Ed25519KeyPair,
} from "./eddsaJcs2022";
import {
  BitstringStatusListService,
  verifyAndCheckStatusList,
  type BitstringStatusListEntry,
} from "./statusList";
import type { TrustedIssuerList } from "./trustedList";
import type { TrustedTimestampAuthority, TrustedTimestampToken } from "./tsa";

export type SealedCredential = CredentialPayload & {
  credentialStatus: BitstringStatusListEntry;
  proof: DataIntegrityProof;
  timestampToken?: TrustedTimestampToken;
};

export type BaselineOutcomeCode =
  | "Verified"
  | "InvalidSignature"
  | "UnknownIssuer"
  | "IssuerMismatch"
  | "KeyCompromised"
  | "KeyExpired"
  | "Revoked"
  | "StatusServerOffline"
  | "InvalidTimestamp";

export interface BaselineVerificationOutcome {
  valid: boolean;
  code: BaselineOutcomeCode;
  message: string;
  verifiedAtMs?: number;
}

export function issueSealedCredential(params: {
  payload: CredentialPayload;
  keyPair: Ed25519KeyPair;
  statusService: BitstringStatusListService;
  statusIndex: number;
  created?: string;
  tsa?: { authority: TrustedTimestampAuthority; timestampIso: string };
}): SealedCredential {
  const withStatus = {
    ...params.payload,
    credentialStatus: params.statusService.createEntry(params.statusIndex),
  };

  const signed = signEddsaJcs2022(withStatus, {
    privateKey: params.keyPair.privateKey,
    verificationMethod: params.keyPair.verificationMethod,
    created: params.created ?? params.payload.validFrom,
  }) as SealedCredential;

  if (params.tsa) {
    const token = params.tsa.authority.issueTimestamp(
      signed as unknown as Record<string, unknown>,
      params.tsa.timestampIso,
    );
    return {
      ...signed,
      timestampToken: token,
    };
  }

  return signed;
}

/**
 * Verifies a sealed credential (`eddsa-jcs-2022` + Trusted Issuer List + W3C Bitstring Status List),
 * optionally using a Trusted Timestamp Authority (TSA) for long-term validation across key
 * compromise or expiry.
 *
 * Key-compromise policy:
 * - Without a valid TSA token: once a key is marked compromised, a verifier CANNOT distinguish
 *   genuine pre-compromise signatures from attacker-backdated signatures (`validFrom` is
 *   self-asserted). Strict validation therefore rejects ALL credentials signed by that key.
 * - With a valid TSA token: if `token.timestamp < key.compromisedAt` (and within key validity),
 *   existence prior to compromise is cryptographically proven, so historical credentials remain
 *   verifiable while backdated post-compromise forgeries are rejected.
 */
export function verifySealedCredential(
  credential: SealedCredential,
  options: {
    trustedList: TrustedIssuerList;
    statusServices: ReadonlyMap<string, BitstringStatusListService>;
    tsa?: TrustedTimestampAuthority;
    nowMs?: number;
  },
): BaselineVerificationOutcome {
  const nowMs = options.nowMs ?? Date.now();
  const { timestampToken, ...signedCore } = credential;

  const keyRec = options.trustedList.get(credential.proof.verificationMethod);
  if (!keyRec) {
    return {
      valid: false,
      code: "UnknownIssuer",
      message: `Verification method not found in Trusted Issuer List: ${credential.proof.verificationMethod}`,
    };
  }

  if (keyRec.issuerId !== credential.issuer.id) {
    return {
      valid: false,
      code: "IssuerMismatch",
      message: `Credential claims issuer ${credential.issuer.id}, but signing key belongs to ${keyRec.issuerId}`,
    };
  }

  const sigValid = verifyEddsaJcs2022(
    signedCore as unknown as Record<string, unknown> & { proof?: DataIntegrityProof },
    keyRec.publicKey,
  );
  if (!sigValid) {
    return {
      valid: false,
      code: "InvalidSignature",
      message: "Ed25519 eddsa-jcs-2022 signature verification failed (payload altered or wrong key)",
    };
  }

  // Evaluate key compromise & expiry (with optional TSA long-term validation)
  let trustedProofTimeMs: number | null = null;
  if (timestampToken && options.tsa) {
    const tsaCheck = options.tsa.verifyTimestamp(
      signedCore as unknown as Record<string, unknown>,
      timestampToken,
    );
    if (!tsaCheck.valid) {
      return {
        valid: false,
        code: "InvalidTimestamp",
        message: "Trusted timestamp token signature or digest mismatch",
      };
    }
    trustedProofTimeMs = tsaCheck.timestampMs;
  }

  if (keyRec.compromisedAtMs !== undefined) {
    if (trustedProofTimeMs === null || trustedProofTimeMs >= keyRec.compromisedAtMs) {
      return {
        valid: false,
        code: "KeyCompromised",
        message:
          trustedProofTimeMs === null
            ? "Issuer key was compromised; without an independent timestamp, pre-compromise issuance cannot be proven"
            : "Timestamp proves credential was not sealed prior to key compromise",
      };
    }
  }

  const checkTimeMs = trustedProofTimeMs ?? nowMs;
  if (checkTimeMs < keyRec.validFromMs || checkTimeMs > keyRec.validUntilMs) {
    return {
      valid: false,
      code: "KeyExpired",
      message: "Issuer signing key is outside its validity period",
    };
  }

  // Check W3C Bitstring Status List revocation
  const statusService = options.statusServices.get(credential.credentialStatus.statusListCredential);
  if (!statusService) {
    return {
      valid: false,
      code: "StatusServerOffline",
      message: `Status list server not found: ${credential.credentialStatus.statusListCredential}`,
    };
  }

  let statusListCred;
  try {
    statusListCred = statusService.fetchStatusList();
  } catch (err) {
    return {
      valid: false,
      code: "StatusServerOffline",
      message: (err as Error).message,
    };
  }

  const statusIdx = Number(credential.credentialStatus.statusListIndex);
  const statusCheck = verifyAndCheckStatusList(statusListCred, statusIdx, keyRec.publicKey);
  if (!statusCheck.signatureValid) {
    return {
      valid: false,
      code: "InvalidSignature",
      message: "Status list credential signature is invalid",
    };
  }
  if (statusCheck.revoked) {
    return {
      valid: false,
      code: "Revoked",
      message: `Credential revoked at status list index ${statusIdx}`,
    };
  }

  return {
    valid: true,
    code: "Verified",
    message:
      trustedProofTimeMs !== null
        ? `Sealed credential verified via eddsa-jcs-2022 + TSA (${new Date(trustedProofTimeMs).toISOString()})`
        : "Sealed credential verified via eddsa-jcs-2022 + Bitstring Status List",
    verifiedAtMs: trustedProofTimeMs ?? nowMs,
  };
}
