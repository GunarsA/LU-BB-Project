import { consortiumMultiSigAbi, credentialRegistryAbi, decodeBytes2Country } from "@lu-bc/core";
import { BaseError, ContractFunctionRevertedError, decodeErrorResult, type Hex } from "viem";

const FRIENDLY_ERRORS: Record<string, string> = {
  OnlyConsortiumAdmin: "Only the Consortium Multi-Sig administrator can perform this action.",
  OnlyActiveAuthority: "Caller is not an active national accreditation authority.",
  UnauthorizedIssuer: "Caller key is not registered as an active university signing key.",
  InstitutionSuspendedError:
    "Institution is suspended: both new batch anchoring and key-initiated revocations are blocked.",
  InstitutionStillActive:
    "Authority fallback revocation is only allowed while the issuing institution is suspended.",
  RegistryIsPaused: "Registry writes are currently paused (Data Act Art. 36 emergency pause).",
  KeyAlreadyAssigned: "This EVM address is already assigned to an institution.",
  InstitutionAlreadySuspended: "Institution is already suspended.",
  InstitutionAlreadyActive: "Institution is already active.",
  BatchNotFoundError: "Batch ID does not exist on-chain.",
  BatchAlreadyInvalidated: "Batch has already been invalidated.",
  ForbiddenBatchAccess: "Forbidden: a university can only revoke credentials inside its own batch.",
  AlreadyRevoked: "This salted credential hash has already been revoked.",
  NotSigner: "Caller is not a Consortium Multi-Sig signer.",
  AlreadyApproved: "This signer has already approved the proposal.",
  NotApproved: "This signer has not approved the proposal.",
  ThresholdNotMet: "Approval threshold (2-of-3) has not been reached yet.",
  ProposalAlreadyExecuted: "This governance proposal has already been executed.",
};

export function decodeContractError(err: unknown): string {
  if (err instanceof BaseError) {
    const revertErr = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertErr instanceof ContractFunctionRevertedError) {
      const errorName = revertErr.data?.errorName;
      if (errorName === "CountryScopeMismatch" && revertErr.data?.args) {
        const [authC, instC] = revertErr.data.args as [Hex, Hex];
        return `CountryScopeMismatch: ${decodeBytes2Country(authC)} authority cannot manage ${decodeBytes2Country(instC)} institutions.`;
      }
      if (errorName && FRIENDLY_ERRORS[errorName]) {
        return `${errorName}: ${FRIENDLY_ERRORS[errorName]}`;
      }
      if (errorName) return `Contract reverted with ${errorName}`;
    }

    // Try manual decode if raw revert data is attached
    const rawData = (err as { data?: Hex }).data;
    if (rawData && typeof rawData === "string" && rawData.startsWith("0x") && rawData.length >= 10) {
      for (const abi of [credentialRegistryAbi, consortiumMultiSigAbi]) {
        try {
          const decoded = decodeErrorResult({ abi, data: rawData });
          if (decoded.errorName === "CountryScopeMismatch" && decoded.args) {
            const [authC, instC] = decoded.args as [Hex, Hex];
            return `CountryScopeMismatch: ${decodeBytes2Country(authC)} authority cannot manage ${decodeBytes2Country(instC)} institutions.`;
          }
          if (FRIENDLY_ERRORS[decoded.errorName]) {
            return `${decoded.errorName}: ${FRIENDLY_ERRORS[decoded.errorName]}`;
          }
          return `Contract reverted with ${decoded.errorName}`;
        } catch {
          // try next ABI
        }
      }
    }

    return err.shortMessage || err.message;
  }

  if (err instanceof Error) return err.message;
  return String(err);
}
