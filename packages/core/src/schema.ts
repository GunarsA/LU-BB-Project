import { z } from "zod";

export const VC_CONTEXT_V2 = "https://www.w3.org/ns/credentials/v2" as const;
export const MERKLE_PROOF_TYPE = "MerkleBatchAnchor2026" as const;
export const FORMAT_VERSION = 1 as const;

const HEX_32_RE = /^0x[0-9a-fA-F]{64}$/;
const ETH_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const RFC3339_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const ISSUER_URN_RE =
  /^urn:lu-bc:eip155:(\d+):(0x[0-9a-fA-F]{40}):institution:(\d+)$/;

export const hex32Schema = z
  .string()
  .regex(HEX_32_RE, "Expected 32-byte 0x-prefixed hex string");

export const ethAddressSchema = z
  .string()
  .regex(ETH_ADDRESS_RE, "Expected 20-byte 0x-prefixed EVM address");

export const achievementSchema = z
  .object({
    award: z.string().min(1),
    programme: z.string().min(1),
    eqfLevel: z.number().int().min(1).max(8),
  })
  .strict();

export const credentialSubjectSchema = z
  .object({
    name: z.string().min(1),
    achievement: achievementSchema,
  })
  .strict();

export const issuerSchema = z
  .object({
    id: z.string().regex(ISSUER_URN_RE, "Invalid issuer URN format"),
    name: z.string().min(1),
  })
  .strict();

/**
 * Unsigned W3C VC v2.0-aligned Academic Diploma payload.
 * Strictly excludes personal identity codes (personas kods) and date of birth.
 */
export const credentialPayloadSchema = z
  .object({
    "@context": z.tuple([z.literal(VC_CONTEXT_V2)]),
    id: z.string().min(1),
    type: z.tuple([z.literal("VerifiableCredential"), z.literal("AcademicDiplomaCredential")]),
    issuer: issuerSchema,
    validFrom: z.string().regex(RFC3339_UTC_RE, "validFrom must be RFC 3339 UTC timestamp"),
    credentialSubject: credentialSubjectSchema,
    syntheticData: z.boolean().optional(),
  })
  .strict();

export const merkleAnchorProofSchema = z
  .object({
    type: z.literal(MERKLE_PROOF_TYPE),
    formatVersion: z.literal(FORMAT_VERSION),
    hashAlgorithm: z.literal("sha-256"),
    canonicalization: z.literal("RFC8785"),
    leafDomain: z.literal("0x00"),
    nodeDomain: z.literal("0x01"),
    chainId: z.number().int().positive(),
    registry: ethAddressSchema,
    batchId: z.number().int().positive(),
    salt: hex32Schema,
    leafHash: hex32Schema,
    merkleProof: z.array(hex32Schema),
    merkleRoot: hex32Schema,
  })
  .strict();

export const anchoredCredentialPackageSchema = credentialPayloadSchema
  .extend({
    proof: merkleAnchorProofSchema,
  })
  .strict();

export type Achievement = z.infer<typeof achievementSchema>;
export type CredentialSubject = z.infer<typeof credentialSubjectSchema>;
export type CredentialIssuer = z.infer<typeof issuerSchema>;
export type CredentialPayload = z.infer<typeof credentialPayloadSchema>;
export type MerkleAnchorProof = z.infer<typeof merkleAnchorProofSchema>;
export type AnchoredCredentialPackage = z.infer<typeof anchoredCredentialPackageSchema>;

export interface ParsedIssuerUrn {
  chainId: number;
  registry: `0x${string}`;
  institutionId: number;
}

export function formatIssuerUrn(
  chainId: number,
  registry: string,
  institutionId: number,
): string {
  return `urn:lu-bc:eip155:${chainId}:${registry.toLowerCase()}:institution:${institutionId}`;
}

export function parseIssuerUrn(urn: string): ParsedIssuerUrn | null {
  const m = ISSUER_URN_RE.exec(urn);
  if (!m) return null;
  return {
    chainId: Number(m[1]),
    registry: m[2]!.toLowerCase() as `0x${string}`,
    institutionId: Number(m[3]),
  };
}
