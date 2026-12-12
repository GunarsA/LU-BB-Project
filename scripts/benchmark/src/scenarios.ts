import type { Address, PublicClient, TestClient } from "viem";
import {
  ANVIL_DEMO_KEYS,
  anchorBatchOnChain,
  BitstringStatusListService,
  buildBatch,
  createRegistryPublicClient,
  createRegistryWalletClient,
  createSeededRng,
  credentialRegistryAbi,
  finalizePackages,
  generateEd25519KeyPair,
  generateSyntheticCohort,
  issueSealedCredential,
  revokeCredentialOnChain,
  TrustedIssuerList,
  TrustedTimestampAuthority,
  verifyAnchoredPackage,
  verifySealedCredential,
  type DeploymentManifest,
} from "@lu-bc/core";

export interface ScenarioRow {
  scenarioId: string;
  scenario: string;
  anchoredResult: string;
  anchoredValid: boolean;
  baselineResult: string;
  baselineValid: boolean;
  baselineTsaResult: string;
  baselineTsaValid: boolean;
  takeaway: string;
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`Scenario assertion failed [${label}]: expected ${String(expected)}, got ${String(actual)}`);
  }
}

/**
 * G6: Executable 11-scenario security & operational matrix comparing:
 *   1. Batch Merkle Anchoring (Solidity CredentialRegistry)
 *   2. Sealed-Credential Baseline (W3C eddsa-jcs-2022 + Bitstring Status List)
 *   3. Sealed-Credential + Trusted Timestamp (eddsa-jcs-2022 + TSA + Bitstring Status List)
 *
 * Every row asserts expected outcomes so regressions fail the benchmark run.
 */
export async function runScenarioMatrix(params: {
  rpcUrl: string;
  manifest: DeploymentManifest;
  publicClient: PublicClient;
  testClient: TestClient;
}): Promise<ScenarioRow[]> {
  const { rpcUrl, manifest, publicClient, testClient } = params;
  const registry = manifest.credentialRegistry as Address;
  const trust = { chainId: manifest.chainId, registry };
  const rows: ScenarioRow[] = [];

  const snap = await testClient.snapshot();
  try {
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry,
      institutionId: manifest.universityOfLatviaId,
      institutionName: "University of Latvia",
      size: 8,
      seed: 20261206,
    });

    const { walletClient: luWallet } = createRegistryWalletClient(
      rpcUrl,
      ANVIL_DEMO_KEYS.universityOfLatvia,
      manifest.chainId,
    );
    const { walletClient: rtuWallet } = createRegistryWalletClient(
      rpcUrl,
      ANVIL_DEMO_KEYS.rigaTechnicalUniversity,
      manifest.chainId,
    );
    const { walletClient: outsiderWallet } = createRegistryWalletClient(
      rpcUrl,
      ANVIL_DEMO_KEYS.outsider,
      manifest.chainId,
    );
    const { walletClient: aicWallet, account: aicAccount } = createRegistryWalletClient(
      rpcUrl,
      ANVIL_DEMO_KEYS.authorityLV,
      manifest.chainId,
    );

    // Anchor LU cohort on-chain
    const built = buildBatch(drafts, { rng: createSeededRng("g6-anchored") });
    const tx = await anchorBatchOnChain({
      publicClient,
      walletClient: luWallet,
      registry,
      merkleRoot: built.rootHex,
      credentialCount: drafts.length,
      metadataUri: "cohort:LU-g6",
    });
    const packages = finalizePackages(built, {
      chainId: manifest.chainId,
      registry,
      batchId: tx.batchId,
    });

    // Baseline setup
    const rng = createSeededRng("g6-baseline");
    const luIssuerId = drafts[0]!.issuer.id;
    const rtuIssuerId = luIssuerId.replace(":institution:1", ":institution:2");
    const luKp = generateEd25519KeyPair(luIssuerId, rng(32));
    const rtuKp = generateEd25519KeyPair(rtuIssuerId, rng(32));
    const outsiderKp = generateEd25519KeyPair("urn:lu-bc:unknown:999", rng(32));

    const trustedList = new TrustedIssuerList();
    trustedList.register({
      issuerId: luIssuerId,
      issuerName: "University of Latvia",
      countryCode: "LV",
      verificationMethod: luKp.verificationMethod,
      publicKey: luKp.publicKey,
      validFromMs: Date.parse("2025-01-01T00:00:00Z"),
      validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
    });
    trustedList.register({
      issuerId: rtuIssuerId,
      issuerName: "Riga Technical University",
      countryCode: "LV",
      verificationMethod: rtuKp.verificationMethod,
      publicKey: rtuKp.publicKey,
      validFromMs: Date.parse("2025-01-01T00:00:00Z"),
      validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
    });

    const statusService = new BitstringStatusListService({
      listUrl: "https://status.lu.lv/credentials/2026",
      issuerId: luIssuerId,
      keyPair: luKp,
    });
    const statusServices = new Map([[statusService.listUrl, statusService]]);
    const tsa = new TrustedTimestampAuthority("urn:tsa:eu-qualified-demo-1", rng(32));

    const issueTimeIso = "2026-06-20T10:00:00Z";
    const checkNowMs = Date.parse("2026-07-01T00:00:00Z");

    const plainCred0 = issueSealedCredential({
      payload: drafts[0]!,
      keyPair: luKp,
      statusService,
      statusIndex: 0,
      created: issueTimeIso,
    });
    const tsaCred0 = issueSealedCredential({
      payload: drafts[0]!,
      keyPair: luKp,
      statusService,
      statusIndex: 0,
      created: issueTimeIso,
      tsa: { authority: tsa, timestampIso: issueTimeIso },
    });

    // S1: Valid credential
    {
      const a = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
      const b = verifySealedCredential(plainCred0, { trustedList, statusServices, nowMs: checkNowMs });
      const t = verifySealedCredential(tsaCred0, { trustedList, statusServices, tsa, nowMs: checkNowMs });
      assertEqual(a.code, "Verified", "S1 anchored");
      assertEqual(b.code, "Verified", "S1 baseline");
      assertEqual(t.code, "Verified", "S1 tsa");
      rows.push({
        scenarioId: "S01",
        scenario: "Valid active credential",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "All three systems verify genuine credentials cleanly.",
      });
    }

    // S2: Altered award
    {
      const alteredA = {
        ...packages[0]!,
        credentialSubject: {
          ...packages[0]!.credentialSubject,
          achievement: { ...packages[0]!.credentialSubject.achievement, award: "Forged PhD" },
        },
      };
      const alteredB = {
        ...plainCred0,
        credentialSubject: {
          ...plainCred0.credentialSubject,
          achievement: { ...plainCred0.credentialSubject.achievement, award: "Forged PhD" },
        },
      };
      const alteredT = {
        ...tsaCred0,
        credentialSubject: {
          ...tsaCred0.credentialSubject,
          achievement: { ...tsaCred0.credentialSubject.achievement, award: "Forged PhD" },
        },
      };
      const a = await verifyAnchoredPackage(alteredA, { publicClient, trust });
      const b = verifySealedCredential(alteredB, { trustedList, statusServices, nowMs: checkNowMs });
      const t = verifySealedCredential(alteredT, { trustedList, statusServices, tsa, nowMs: checkNowMs });
      assertEqual(a.code, "Tampered", "S2 anchored");
      assertEqual(b.code, "InvalidSignature", "S2 baseline");
      assertEqual(t.code, "InvalidSignature", "S2 tsa");
      rows.push({
        scenarioId: "S02",
        scenario: "Tampered award field",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "All three detect any byte alteration immediately on the verifier side.",
      });
    }

    // S3: Revoked credential
    {
      const plainCred1 = issueSealedCredential({
        payload: drafts[1]!,
        keyPair: luKp,
        statusService,
        statusIndex: 1,
      });
      const tsaCred1 = issueSealedCredential({
        payload: drafts[1]!,
        keyPair: luKp,
        statusService,
        statusIndex: 1,
        tsa: { authority: tsa, timestampIso: issueTimeIso },
      });

      await revokeCredentialOnChain({
        publicClient,
        walletClient: luWallet,
        registry,
        batchId: tx.batchId,
        saltedLeafHash: packages[1]!.proof.leafHash as `0x${string}`,
      });
      statusService.revoke(1);

      const a = await verifyAnchoredPackage(packages[1]!, { publicClient, trust });
      const b = verifySealedCredential(plainCred1, { trustedList, statusServices, nowMs: checkNowMs });
      const t = verifySealedCredential(tsaCred1, { trustedList, statusServices, tsa, nowMs: checkNowMs });
      assertEqual(a.code, "Revoked", "S3 anchored");
      assertEqual(b.code, "Revoked", "S3 baseline");
      assertEqual(t.code, "Revoked", "S3 tsa");
      rows.push({
        scenarioId: "S03",
        scenario: "Revoked credential",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "Anchored preserves issuance timestamp on-chain; baseline relies on issuer status list.",
      });
    }

    // S4: Unknown / unregistered issuer
    {
      let anchoredRejected = false;
      try {
        await anchorBatchOnChain({
          publicClient,
          walletClient: outsiderWallet,
          registry,
          merkleRoot: built.rootHex,
          credentialCount: 1,
          metadataUri: "unauthorized",
        });
      } catch {
        anchoredRejected = true;
      }
      assertEqual(anchoredRejected, true, "S4 anchored revert");

      const fakeSealed = issueSealedCredential({
        payload: drafts[2]!,
        keyPair: outsiderKp,
        statusService,
        statusIndex: 2,
      });
      const fakeTsa = issueSealedCredential({
        payload: drafts[2]!,
        keyPair: outsiderKp,
        statusService,
        statusIndex: 2,
        tsa: { authority: tsa, timestampIso: issueTimeIso },
      });
      const b = verifySealedCredential(fakeSealed, { trustedList, statusServices, nowMs: checkNowMs });
      const t = verifySealedCredential(fakeTsa, { trustedList, statusServices, tsa, nowMs: checkNowMs });
      assertEqual(b.code, "UnknownIssuer", "S4 baseline");
      assertEqual(t.code, "UnknownIssuer", "S4 tsa");
      rows.push({
        scenarioId: "S04",
        scenario: "Unknown / unregistered issuer",
        anchoredResult: "Reverted(UnauthorizedIssuer)",
        anchoredValid: false,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "Smart contract blocks unauthorized anchoring at write time; baseline rejects at verify time.",
      });
    }

    // S5: Issuer impersonation (legitimate RTU claims to be LU)
    {
      const impBuilt = buildBatch([drafts[3]!], { rng: createSeededRng("g6-imp") });
      const impTx = await anchorBatchOnChain({
        publicClient,
        walletClient: rtuWallet,
        registry,
        merkleRoot: impBuilt.rootHex,
        credentialCount: 1,
        metadataUri: "cohort:impersonate",
      });
      const [impPkg] = finalizePackages(impBuilt, {
        chainId: manifest.chainId,
        registry,
        batchId: impTx.batchId,
      });

      const impSealed = issueSealedCredential({
        payload: drafts[3]!, // claims LU
        keyPair: rtuKp, // signed by RTU
        statusService,
        statusIndex: 3,
      });
      const impTsa = issueSealedCredential({
        payload: drafts[3]!,
        keyPair: rtuKp,
        statusService,
        statusIndex: 3,
        tsa: { authority: tsa, timestampIso: issueTimeIso },
      });

      const a = await verifyAnchoredPackage(impPkg!, { publicClient, trust });
      const b = verifySealedCredential(impSealed, { trustedList, statusServices, nowMs: checkNowMs });
      const t = verifySealedCredential(impTsa, { trustedList, statusServices, tsa, nowMs: checkNowMs });
      assertEqual(a.code, "IssuerMismatch", "S5 anchored");
      assertEqual(b.code, "IssuerMismatch", "S5 baseline");
      assertEqual(t.code, "IssuerMismatch", "S5 tsa");
      rows.push({
        scenarioId: "S05",
        scenario: "Issuer impersonation (RTU claims LU)",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "Verifier issuer-ID binding catches impersonation across all three systems.",
      });
    }

    // S6: Forbidden cross-institution revocation (RTU tries to revoke LU's credential)
    {
      let crossRevRejected = false;
      try {
        await revokeCredentialOnChain({
          publicClient,
          walletClient: rtuWallet,
          registry,
          batchId: tx.batchId,
          saltedLeafHash: packages[2]!.proof.leafHash as `0x${string}`,
        });
      } catch {
        crossRevRejected = true;
      }
      assertEqual(crossRevRejected, true, "S6 cross-institution revocation revert");
      rows.push({
        scenarioId: "S06",
        scenario: "Forbidden cross-institution revocation",
        anchoredResult: "Reverted(ForbiddenBatchAccess)",
        anchoredValid: false,
        baselineResult: "IsolatedByIssuerEndpoint",
        baselineValid: false,
        baselineTsaResult: "IsolatedByIssuerEndpoint",
        baselineTsaValid: false,
        takeaway: "Enforced on-chain via institutionId ownership; in baseline by separate issuer-hosted endpoints.",
      });
    }

    // S7 & S8: Issuer key compromised after issuance (old genuine diploma vs backdated forgery)
    {
      const compromiseMs = Date.parse("2026-08-01T00:00:00Z");
      const postCompromiseIso = "2026-08-05T12:00:00Z";
      const laterCheckMs = Date.parse("2026-09-01T00:00:00Z");

      // AIC suspends LU on-chain; trustedList marks LU key compromised on Aug 1
      const suspHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "suspendInstitution",
        args: [BigInt(manifest.universityOfLatviaId)],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: suspHash });
      trustedList.markCompromised(luKp.verificationMethod, compromiseMs);

      // S7: Pre-compromise genuine credential checked AFTER key compromise
      const aOld = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
      const bOld = verifySealedCredential(plainCred0, {
        trustedList,
        statusServices,
        nowMs: laterCheckMs,
      });
      const tOld = verifySealedCredential(tsaCred0, {
        trustedList,
        statusServices,
        tsa,
        nowMs: laterCheckMs,
      });
      assertEqual(aOld.code, "Verified", "S7 anchored");
      assertEqual(aOld.institutionCurrentlyActive, false, "S7 anchored inactive flag");
      assertEqual(bOld.code, "KeyCompromised", "S7 baseline");
      assertEqual(tOld.code, "Verified", "S7 tsa");

      rows.push({
        scenarioId: "S07",
        scenario: "Key compromised after issuance (genuine old diploma)",
        anchoredResult: "Verified(IssuerSuspendedFlag)",
        anchoredValid: aOld.valid,
        baselineResult: bOld.code,
        baselineValid: bOld.valid,
        baselineTsaResult: tOld.code,
        baselineTsaValid: tOld.valid,
        takeaway: "Plain signatures break on key compromise; both blockchain anchoring and TSA preserve old diplomas.",
      });

      // S8: Attacker with stolen key tries to issue a backdated credential (validFrom = June 20)
      let anchoredPostCompromiseBlocked = false;
      try {
        await anchorBatchOnChain({
          publicClient,
          walletClient: luWallet,
          registry,
          merkleRoot: built.rootHex,
          credentialCount: 1,
          metadataUri: "attacker-backdated",
        });
      } catch {
        anchoredPostCompromiseBlocked = true;
      }
      assertEqual(anchoredPostCompromiseBlocked, true, "S8 anchored blocked");

      const backdatedPlain = issueSealedCredential({
        payload: drafts[4]!,
        keyPair: luKp,
        statusService,
        statusIndex: 4,
        created: issueTimeIso, // attacker lies about created date
      });
      const backdatedTsa = issueSealedCredential({
        payload: drafts[4]!,
        keyPair: luKp,
        statusService,
        statusIndex: 4,
        created: issueTimeIso,
        tsa: { authority: tsa, timestampIso: postCompromiseIso }, // honest TSA stamps Aug 5
      });

      const bBack = verifySealedCredential(backdatedPlain, {
        trustedList,
        statusServices,
        nowMs: laterCheckMs,
      });
      const tBack = verifySealedCredential(backdatedTsa, {
        trustedList,
        statusServices,
        tsa,
        nowMs: laterCheckMs,
      });
      assertEqual(bBack.code, "KeyCompromised", "S8 baseline");
      assertEqual(tBack.code, "KeyCompromised", "S8 tsa");

      rows.push({
        scenarioId: "S08",
        scenario: "Attacker backdates forgery with stolen key",
        anchoredResult: "Reverted(InstitutionSuspended)",
        anchoredValid: false,
        baselineResult: bBack.code,
        baselineValid: bBack.valid,
        baselineTsaResult: tBack.code,
        baselineTsaValid: tBack.valid,
        takeaway: "All three reject backdated forgeries; plain baseline only achieves this by sacrificing S07.",
      });

      // S9: Suspended stolen key attempts to grief graduates by revoking valid historical diplomas
      let suspendedRevokeBlocked = false;
      try {
        await revokeCredentialOnChain({
          publicClient,
          walletClient: luWallet,
          registry,
          batchId: tx.batchId,
          saltedLeafHash: packages[0]!.proof.leafHash as `0x${string}`,
        });
      } catch {
        suspendedRevokeBlocked = true;
      }
      assertEqual(suspendedRevokeBlocked, true, "S9 suspended key revoke blocked");
      rows.push({
        scenarioId: "S09",
        scenario: "Suspended key attempts mass revocation griefing",
        anchoredResult: "Reverted(InstitutionSuspended)",
        anchoredValid: false,
        baselineResult: "DependsOnServerAccessControl",
        baselineValid: false,
        baselineTsaResult: "DependsOnServerAccessControl",
        baselineTsaValid: false,
        takeaway: "Contract blocks suspended keys from revoking; country authority retains fallback revocation.",
      });
    }

    // S10: Issuer revocation / status server offline
    {
      // Reinstate LU on-chain and reset trustedList key to isolate status-server availability
      const reinstateHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "reinstateInstitution",
        args: [BigInt(manifest.universityOfLatviaId)],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: reinstateHash });

      const cleanList = new TrustedIssuerList();
      cleanList.register({
        issuerId: luIssuerId,
        issuerName: "University of Latvia",
        countryCode: "LV",
        verificationMethod: luKp.verificationMethod,
        publicKey: luKp.publicKey,
        validFromMs: Date.parse("2025-01-01T00:00:00Z"),
        validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
      });
      statusService.online = false;

      const a = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
      const b = verifySealedCredential(plainCred0, {
        trustedList: cleanList,
        statusServices,
        nowMs: checkNowMs,
      });
      const t = verifySealedCredential(tsaCred0, {
        trustedList: cleanList,
        statusServices,
        tsa,
        nowMs: checkNowMs,
      });
      assertEqual(a.code, "Verified", "S10 anchored");
      assertEqual(a.institutionCurrentlyActive, true, "S10 anchored active issuer");
      assertEqual(b.code, "StatusServerOffline", "S10 baseline");
      assertEqual(t.code, "StatusServerOffline", "S10 tsa");
      statusService.online = true;

      rows.push({
        scenarioId: "S10",
        scenario: "University status / revocation server offline",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "Shared ledger decouples revocation checks from the university's own server uptime.",
      });
    }

    // S11: Blockchain RPC node unavailable
    {
      const cleanList = new TrustedIssuerList();
      cleanList.register({
        issuerId: luIssuerId,
        issuerName: "University of Latvia",
        countryCode: "LV",
        verificationMethod: luKp.verificationMethod,
        publicKey: luKp.publicKey,
        validFromMs: Date.parse("2025-01-01T00:00:00Z"),
        validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
      });
      const deadClient = createRegistryPublicClient("http://127.0.0.1:19999", manifest.chainId);
      const a = await verifyAnchoredPackage(packages[0]!, { publicClient: deadClient, trust });
      const b = verifySealedCredential(plainCred0, {
        trustedList: cleanList,
        statusServices,
        nowMs: checkNowMs,
      });
      const t = verifySealedCredential(tsaCred0, {
        trustedList: cleanList,
        statusServices,
        tsa,
        nowMs: checkNowMs,
      });
      assertEqual(a.code, "NodeUnavailable", "S11 anchored");
      assertEqual(b.code, "Verified", "S11 baseline");
      assertEqual(t.code, "Verified", "S11 tsa");

      rows.push({
        scenarioId: "S11",
        scenario: "Blockchain RPC node unavailable",
        anchoredResult: a.code,
        anchoredValid: a.valid,
        baselineResult: b.code,
        baselineValid: b.valid,
        baselineTsaResult: t.code,
        baselineTsaValid: t.valid,
        takeaway: "Anchored system trades issuer-server dependency for blockchain RPC availability.",
      });
    }
  } finally {
    await testClient.revert({ id: snap });
  }

  return rows;
}
