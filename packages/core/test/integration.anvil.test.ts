import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createTestClient, http } from "viem";
import { foundry } from "viem/chains";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ANVIL_DEMO_KEYS,
  anchorBatchOnChain,
  buildBatch,
  createRegistryPublicClient,
  createRegistryWalletClient,
  createSeededRng,
  credentialRegistryAbi,
  extractCredentialFromPdf,
  finalizePackages,
  generateSyntheticCohort,
  parseDeploymentManifest,
  renderCredentialPdf,
  revokeCredentialOnChain,
  verifyAnchoredPackage,
  type DeploymentManifest,
} from "../src";
import { loadBundledFontsNode } from "../src/pdfNode";

const RPC_URL = process.env.RPC_URL;
const DEPLOYMENT_FILE = process.env.DEPLOYMENT_FILE;

const shouldRunIntegration = Boolean(RPC_URL && DEPLOYMENT_FILE && existsSync(resolve(DEPLOYMENT_FILE)));

describe.skipIf(!shouldRunIntegration)("End-to-end integration against local Anvil", () => {
  let manifest: DeploymentManifest;
  let publicClient: ReturnType<typeof createRegistryPublicClient>;
  let testClient: ReturnType<typeof createTestClient>;
  let snapshotId: `0x${string}`;

  beforeAll(() => {
    manifest = parseDeploymentManifest(
      JSON.parse(readFileSync(resolve(DEPLOYMENT_FILE!), "utf8")),
    );
    publicClient = createRegistryPublicClient(RPC_URL!, manifest.chainId);
    testClient = createTestClient({
      chain: foundry,
      mode: "anvil",
      transport: http(RPC_URL!),
    });
  });

  beforeEach(async () => {
    snapshotId = await testClient.snapshot();
  });

  afterEach(async () => {
    await testClient.revert({ id: snapshotId });
  });

  it("verifies valid JSON & PDF-embedded package, detects tampering, revocation, unknown batch, and untrusted registry", async () => {
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry,
      institutionId: manifest.universityOfLatviaId,
      institutionName: "University of Latvia",
      size: 8,
      seed: 2026,
    });
    const built = buildBatch(drafts, { rng: createSeededRng("int-1") });
    const { walletClient: luWallet } = createRegistryWalletClient(
      RPC_URL!,
      ANVIL_DEMO_KEYS.universityOfLatvia,
      manifest.chainId,
    );

    const tx = await anchorBatchOnChain({
      publicClient,
      walletClient: luWallet,
      registry: manifest.credentialRegistry as `0x${string}`,
      merkleRoot: built.rootHex,
      credentialCount: drafts.length,
      metadataUri: "cohort:LU-integration",
    });

    const packages = finalizePackages(built, {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: tx.batchId,
    });
    const trust = {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
    };

    // 1. Valid JSON
    const ok = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
    expect(ok.valid).toBe(true);
    expect(ok.code).toBe("Verified");
    expect(ok.institutionName).toBe("University of Latvia");
    expect(ok.countryCode).toBe("LV");
    expect(ok.institutionCurrentlyActive).toBe(true);

    // 2. Round-trip via PDF embedded attachment
    const pdfBytes = await renderCredentialPdf(packages[0]!, loadBundledFontsNode());
    const extracted = await extractCredentialFromPdf(pdfBytes);
    const okPdf = await verifyAnchoredPackage(extracted, { publicClient, trust });
    expect(okPdf.valid).toBe(true);
    expect(okPdf.code).toBe("Verified");

    // 3. Altered award
    const altered = {
      ...packages[0]!,
      credentialSubject: {
        ...packages[0]!.credentialSubject,
        achievement: { ...packages[0]!.credentialSubject.achievement, award: "Forged PhD" },
      },
    };
    const tampered = await verifyAnchoredPackage(altered, { publicClient, trust });
    expect(tampered.valid).toBe(false);
    expect(tampered.code).toBe("Tampered");

    // 4. Untrusted registry
    const wrongRegistry = await verifyAnchoredPackage(packages[0]!, {
      publicClient,
      trust: { chainId: manifest.chainId, registry: "0x000000000000000000000000000000000000dead" },
    });
    expect(wrongRegistry.code).toBe("UntrustedRegistry");

    // 5. Unknown batch
    const badBatch = { ...packages[0]!, proof: { ...packages[0]!.proof, batchId: 9999 } };
    const missing = await verifyAnchoredPackage(badBatch, { publicClient, trust });
    expect(missing.code).toBe("UnknownBatch");

    // 6. Revocation
    await revokeCredentialOnChain({
      publicClient,
      walletClient: luWallet,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: tx.batchId,
      saltedLeafHash: packages[0]!.proof.leafHash as `0x${string}`,
    });
    const rev = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
    expect(rev.valid).toBe(false);
    expect(rev.code).toBe("Revoked");
    expect(rev.revokedAt).toBeGreaterThan(0);
    expect(rev.anchoredAt).toBeGreaterThan(0);

    // Unrevoked sibling remains valid
    const sibling = await verifyAnchoredPackage(packages[1]!, { publicClient, trust });
    expect(sibling.valid).toBe(true);
  });

  it("blocks issuer impersonation (RTU anchors credential claiming LU)", async () => {
    const luClaimedDrafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry,
      institutionId: manifest.universityOfLatviaId, // claims LU (id 1)
      institutionName: "University of Latvia",
      size: 4,
      seed: 77,
    });
    const built = buildBatch(luClaimedDrafts, { rng: createSeededRng("impersonate") });

    // Anchored by RTU (id 2)!
    const { walletClient: rtuWallet } = createRegistryWalletClient(
      RPC_URL!,
      ANVIL_DEMO_KEYS.rigaTechnicalUniversity,
      manifest.chainId,
    );
    const tx = await anchorBatchOnChain({
      publicClient,
      walletClient: rtuWallet,
      registry: manifest.credentialRegistry as `0x${string}`,
      merkleRoot: built.rootHex,
      credentialCount: luClaimedDrafts.length,
      metadataUri: "cohort:impersonation-attempt",
    });

    const packages = finalizePackages(built, {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: tx.batchId,
    });

    const res = await verifyAnchoredPackage(packages[0]!, {
      publicClient,
      trust: {
        chainId: manifest.chainId,
        registry: manifest.credentialRegistry as `0x${string}`,
      },
    });
    expect(res.valid).toBe(false);
    expect(res.code).toBe("IssuerMismatch");
  });

  it("preserves pre-suspension diplomas, handles batch invalidation, and reports NodeUnavailable", async () => {
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry,
      institutionId: manifest.universityOfLatviaId,
      institutionName: "University of Latvia",
      size: 4,
      seed: 303,
    });
    const built = buildBatch(drafts, { rng: createSeededRng("suspend-int") });
    const { walletClient: luWallet } = createRegistryWalletClient(
      RPC_URL!,
      ANVIL_DEMO_KEYS.universityOfLatvia,
      manifest.chainId,
    );
    const { walletClient: aicWallet, account: aicAccount } = createRegistryWalletClient(
      RPC_URL!,
      ANVIL_DEMO_KEYS.authorityLV,
      manifest.chainId,
    );

    const tx = await anchorBatchOnChain({
      publicClient,
      walletClient: luWallet,
      registry: manifest.credentialRegistry as `0x${string}`,
      merkleRoot: built.rootHex,
      credentialCount: drafts.length,
      metadataUri: "cohort:pre-suspension",
    });
    const packages = finalizePackages(built, {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: tx.batchId,
    });
    const trust = {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
    };

    // AIC suspends LU
    const suspHash = await aicWallet.writeContract({
      address: manifest.credentialRegistry as `0x${string}`,
      abi: credentialRegistryAbi,
      functionName: "suspendInstitution",
      args: [BigInt(manifest.universityOfLatviaId)],
      account: aicAccount,
      chain: aicWallet.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: suspHash });

    // Pre-suspension credential stays Verified with institutionCurrentlyActive == false
    const afterSusp = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
    expect(afterSusp.valid).toBe(true);
    expect(afterSusp.code).toBe("Verified");
    expect(afterSusp.institutionCurrentlyActive).toBe(false);

    // Emergency batch invalidation by AIC
    const invHash = await aicWallet.writeContract({
      address: manifest.credentialRegistry as `0x${string}`,
      abi: credentialRegistryAbi,
      functionName: "invalidateBatch",
      args: [BigInt(tx.batchId), "Simulated compromised batch"],
      account: aicAccount,
      chain: aicWallet.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: invHash });

    const invalidated = await verifyAnchoredPackage(packages[0]!, { publicClient, trust });
    expect(invalidated.valid).toBe(false);
    expect(invalidated.code).toBe("BatchInvalidated");

    // Unreachable node
    const deadClient = createRegistryPublicClient("http://127.0.0.1:19999", manifest.chainId);
    const offline = await verifyAnchoredPackage(packages[0]!, { publicClient: deadClient, trust });
    expect(offline.valid).toBe(false);
    expect(offline.code).toBe("NodeUnavailable");
  });
});
