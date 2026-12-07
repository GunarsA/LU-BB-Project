import type { Address, PublicClient } from "viem";
import { stripProof } from "./batch";
import { bytesToHex, normalizeHex32, type Hex32 } from "./bytes";
import { canonicalizeBytes } from "./canonical";
import { verifyOnChain } from "./chain";
import { hashLeafHex } from "./hash";
import { computeRootFromProof } from "./merkle";
import {
  anchoredCredentialPackageSchema,
  parseIssuerUrn,
  type AnchoredCredentialPackage,
} from "./schema";

export type VerificationOutcomeCode =
  | "Verified"
  | "MalformedPackage"
  | "UntrustedRegistry"
  | "Tampered"
  | "UnknownBatch"
  | "BatchInvalidated"
  | "Revoked"
  | "IssuerMismatch"
  | "NodeUnavailable";

export interface VerifierTrustConfig {
  chainId: number;
  registry: Address;
}

export interface VerificationOutcome {
  valid: boolean;
  code: VerificationOutcomeCode;
  message: string;
  recomputedLeafHash?: Hex32;
  recomputedRoot?: Hex32;
  batchId?: number;
  institutionId?: number;
  institutionName?: string;
  countryCode?: string;
  institutionCurrentlyActive?: boolean;
  anchoredAt?: number;
  revokedAt?: number;
  credential?: AnchoredCredentialPackage;
}

/**
 * Full client-side verification pipeline for an anchored credential package:
 *   1. Validate JSON schema & formatVersion.
 *   2. Ensure package chainId & registry match the verifier's own trusted configuration.
 *   3. Recompute salted leaf hash & Merkle root locally (never trust hints in the file).
 *   4. Query the smart contract via read-only `eth_call` (`verifyCredential`).
 *   5. Enforce that the credential's claimed `issuer.id` institution matches the on-chain
 *      institution that actually anchored the batch (prevents cross-issuer impersonation).
 */
export async function verifyAnchoredPackage(
  rawPackage: unknown,
  options: {
    publicClient: PublicClient;
    trust: VerifierTrustConfig;
  },
): Promise<VerificationOutcome> {
  // Step 1: Schema & format validation
  const parsed = anchoredCredentialPackageSchema.safeParse(rawPackage);
  if (!parsed.success) {
    return {
      valid: false,
      code: "MalformedPackage",
      message: `Invalid credential package schema: ${parsed.error.issues[0]?.message ?? "unknown error"}`,
    };
  }
  const pkg = parsed.data;

  // Step 2: Check against verifier's trusted chain & registry (never trust package blindly)
  const trustedRegistry = options.trust.registry.toLowerCase();
  if (
    pkg.proof.chainId !== options.trust.chainId ||
    pkg.proof.registry.toLowerCase() !== trustedRegistry
  ) {
    return {
      valid: false,
      code: "UntrustedRegistry",
      message: `Package references untrusted chain/registry (${pkg.proof.chainId}:${pkg.proof.registry}); verifier trusts ${options.trust.chainId}:${trustedRegistry}`,
      credential: pkg,
    };
  }

  const parsedIssuer = parseIssuerUrn(pkg.issuer.id);
  if (
    !parsedIssuer ||
    parsedIssuer.chainId !== options.trust.chainId ||
    parsedIssuer.registry !== trustedRegistry
  ) {
    return {
      valid: false,
      code: "UntrustedRegistry",
      message: `Credential issuer URN (${pkg.issuer.id}) does not belong to the trusted registry`,
      credential: pkg,
    };
  }

  // Step 3: Recompute salted leaf hash & Merkle root locally
  let recomputedLeafHash: Hex32;
  let recomputedRoot: Hex32;
  try {
    const unsignedPayload = stripProof(pkg);
    const canonicalBytes = canonicalizeBytes(unsignedPayload);
    recomputedLeafHash = hashLeafHex(pkg.proof.salt, canonicalBytes);
    recomputedRoot = bytesToHex(computeRootFromProof(recomputedLeafHash, pkg.proof.merkleProof));
  } catch (err) {
    return {
      valid: false,
      code: "MalformedPackage",
      message: `Failed to recompute credential hash: ${(err as Error).message}`,
      credential: pkg,
    };
  }

  // Fast local hint check (if hints were present and already disagree, payload was tampered)
  const claimedLeaf = normalizeHex32(pkg.proof.leafHash);
  const claimedRoot = normalizeHex32(pkg.proof.merkleRoot);
  if (recomputedLeafHash !== claimedLeaf || recomputedRoot !== claimedRoot) {
    return {
      valid: false,
      code: "Tampered",
      message: "Credential payload or proof does not match recomputed cryptographic hashes",
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      credential: pkg,
    };
  }

  // Step 4: On-chain verification via zero-gas eth_call
  let onChain;
  try {
    onChain = await verifyOnChain({
      publicClient: options.publicClient,
      registry: options.trust.registry,
      batchId: pkg.proof.batchId,
      saltedLeafHash: recomputedLeafHash,
      merkleProof: pkg.proof.merkleProof.map((h) => normalizeHex32(h)),
    });
  } catch (err) {
    return {
      valid: false,
      code: "NodeUnavailable",
      message: `Unable to reach blockchain RPC node: ${(err as Error).message}`,
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      credential: pkg,
    };
  }

  if (onChain.status === "BatchNotFound") {
    return {
      valid: false,
      code: "UnknownBatch",
      message: `Batch #${pkg.proof.batchId} does not exist in the trusted registry`,
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      credential: pkg,
    };
  }

  if (onChain.status === "BatchInvalidated") {
    return {
      valid: false,
      code: "BatchInvalidated",
      message: `Batch #${pkg.proof.batchId} was invalidated by an accreditation authority or consortium admin`,
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      institutionId: onChain.institutionId,
      institutionName: onChain.institutionName,
      countryCode: onChain.countryCode,
      institutionCurrentlyActive: onChain.institutionCurrentlyActive,
      anchoredAt: onChain.anchoredAt,
      credential: pkg,
    };
  }

  if (onChain.status === "InvalidProof") {
    return {
      valid: false,
      code: "Tampered",
      message: "Merkle proof does not match the on-chain batch root",
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      institutionId: onChain.institutionId,
      institutionName: onChain.institutionName,
      countryCode: onChain.countryCode,
      institutionCurrentlyActive: onChain.institutionCurrentlyActive,
      anchoredAt: onChain.anchoredAt,
      credential: pkg,
    };
  }

  // Step 5: Issuer-binding check (prevents one legitimate issuer impersonating another)
  if (parsedIssuer.institutionId !== onChain.institutionId) {
    return {
      valid: false,
      code: "IssuerMismatch",
      message: `Credential claims institution #${parsedIssuer.institutionId} (${pkg.issuer.name}), but batch #${pkg.proof.batchId} was anchored by institution #${onChain.institutionId} (${onChain.institutionName})`,
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      institutionId: onChain.institutionId,
      institutionName: onChain.institutionName,
      countryCode: onChain.countryCode,
      institutionCurrentlyActive: onChain.institutionCurrentlyActive,
      anchoredAt: onChain.anchoredAt,
      credential: pkg,
    };
  }

  if (onChain.status === "Revoked") {
    return {
      valid: false,
      code: "Revoked",
      message: `Credential was revoked on ${new Date(onChain.revokedAt * 1000).toISOString()}`,
      recomputedLeafHash,
      recomputedRoot,
      batchId: pkg.proof.batchId,
      institutionId: onChain.institutionId,
      institutionName: onChain.institutionName,
      countryCode: onChain.countryCode,
      institutionCurrentlyActive: onChain.institutionCurrentlyActive,
      anchoredAt: onChain.anchoredAt,
      revokedAt: onChain.revokedAt,
      credential: pkg,
    };
  }

  // Step 6: Valid!
  const suspensionNote = onChain.institutionCurrentlyActive
    ? ""
    : " (Note: issuing institution is currently suspended, but this credential was validly anchored prior to suspension.)";

  return {
    valid: true,
    code: "Verified",
    message: `Credential verified against batch #${pkg.proof.batchId} anchored by ${onChain.institutionName} (${onChain.countryCode})${suspensionNote}`,
    recomputedLeafHash,
    recomputedRoot,
    batchId: pkg.proof.batchId,
    institutionId: onChain.institutionId,
    institutionName: onChain.institutionName,
    countryCode: onChain.countryCode,
    institutionCurrentlyActive: onChain.institutionCurrentlyActive,
    anchoredAt: onChain.anchoredAt,
    revokedAt: 0,
    credential: pkg,
  };
}
