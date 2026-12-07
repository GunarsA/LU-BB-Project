import { encodeFunctionData, type Address, type PublicClient, type TestClient } from "viem";
import {
  ANVIL_DEMO_KEYS,
  anchorBatchOnChain,
  buildMerkleTree,
  bytesToHex,
  createRegistryWalletClient,
  createSeededRng,
  credentialRegistryAbi,
  getMerkleProofHex,
  hashLeafHex,
  revokeCredentialOnChain,
  revokeCredentialsBatchOnChain,
  utf8ToBytes,
  type DeploymentManifest,
  type Hex32,
} from "@lu-bc/core";
import { round, summarizeSamples } from "./csv";

export interface GasIssuanceRow {
  batchSize: number;
  proofHashes: number;
  coldGas: number;
  warmMedianGas: number;
  warmMinGas: number;
  warmMaxGas: number;
  coldGasPerCredential: number;
  warmGasPerCredential: number;
  repeats: number;
}

export interface GasOperationRow {
  operation: string;
  actor: string;
  count: number;
  gasUsed: number;
  gasPerItem: number;
  notes: string;
}

export interface GasVerifyDepthRow {
  batchSize: number;
  proofDepth: number;
  estimatedGasEthCall: number;
  txFeeWei: number;
}

const ISSUANCE_SIZES = [1, 16, 64, 256, 1024, 4096] as const;
const REPEATS = 5;

function makeFastLeaves(count: number, seed: string): Hex32[] {
  const rng = createSeededRng(seed);
  const leaves: Hex32[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const salt = bytesToHex(rng(32));
    leaves[i] = hashLeafHex(salt, utf8ToBytes(`{"id":"urn:uuid:bench-${i}","eqf":7}`));
  }
  return leaves;
}

export async function runGasBenchmarks(params: {
  rpcUrl: string;
  manifest: DeploymentManifest;
  publicClient: PublicClient;
  testClient: TestClient;
}): Promise<{
  issuance: GasIssuanceRow[];
  operations: GasOperationRow[];
  verifyDepth: GasVerifyDepthRow[];
}> {
  const { rpcUrl, manifest, publicClient, testClient } = params;
  const registry = manifest.credentialRegistry as Address;

  const { walletClient: luWallet } = createRegistryWalletClient(
    rpcUrl,
    ANVIL_DEMO_KEYS.universityOfLatvia,
    manifest.chainId,
  );
  const { walletClient: aicWallet, account: aicAccount } = createRegistryWalletClient(
    rpcUrl,
    ANVIL_DEMO_KEYS.authorityLV,
    manifest.chainId,
  );

  // ---------------------------------------------------------------------------
  // G1: Batch issuance gas across cohort sizes (cold first vs warm repeats)
  // ---------------------------------------------------------------------------
  const issuance: GasIssuanceRow[] = [];

  for (const size of ISSUANCE_SIZES) {
    const snap = await testClient.snapshot();
    try {
      const leaves = makeFastLeaves(size, `g1-size-${size}`);
      const tree = buildMerkleTree(leaves);
      const proofHashes = getMerkleProofHex(tree, 0).length;

      // Cold first batch for LU (initializes _institutionBatchIds array length slot)
      const coldTx = await anchorBatchOnChain({
        publicClient,
        walletClient: luWallet,
        registry,
        merkleRoot: tree.rootHex,
        credentialCount: size,
        metadataUri: `cohort:LU-2026-n${size}-r0`,
      });
      const coldGas = Number(coldTx.gasUsed);

      // Warm subsequent batches (REPEATS runs)
      const warmSamples: number[] = [];
      for (let r = 1; r <= REPEATS; r++) {
        const tx = await anchorBatchOnChain({
          publicClient,
          walletClient: luWallet,
          registry,
          merkleRoot: tree.rootHex,
          credentialCount: size,
          metadataUri: `cohort:LU-2026-n${size}-r${r}`,
        });
        warmSamples.push(Number(tx.gasUsed));
      }
      const stats = summarizeSamples(warmSamples);

      issuance.push({
        batchSize: size,
        proofHashes,
        coldGas,
        warmMedianGas: Math.round(stats.median),
        warmMinGas: Math.round(stats.min),
        warmMaxGas: Math.round(stats.max),
        coldGasPerCredential: round(coldGas / size, 2),
        warmGasPerCredential: round(stats.median / size, 2),
        repeats: REPEATS,
      });
    } finally {
      await testClient.revert({ id: snap });
    }
  }

  // ---------------------------------------------------------------------------
  // G2: Revocation & Governance operations
  // ---------------------------------------------------------------------------
  const operations: GasOperationRow[] = [];
  {
    const snap = await testClient.snapshot();
    try {
      const leaves = makeFastLeaves(64, "g2-ops");
      const tree = buildMerkleTree(leaves);

      const batchTx = await anchorBatchOnChain({
        publicClient,
        walletClient: luWallet,
        registry,
        merkleRoot: tree.rootHex,
        credentialCount: 64,
        metadataUri: "cohort:LU-g2",
      });
      const batchId = batchTx.batchId;

      // Single revocation
      const rev1 = await revokeCredentialOnChain({
        publicClient,
        walletClient: luWallet,
        registry,
        batchId,
        saltedLeafHash: leaves[0]!,
      });
      operations.push({
        operation: "revokeCredential (single)",
        actor: "Active University",
        count: 1,
        gasUsed: Number(rev1.gasUsed),
        gasPerItem: Number(rev1.gasUsed),
        notes: "Stores saltedLeafHash => timestamp",
      });

      // Batch revocations: k = 1, 10, 50
      let offset = 1;
      for (const k of [1, 10, 50]) {
        const slice = leaves.slice(offset, offset + k);
        offset += k;
        const tx = await revokeCredentialsBatchOnChain({
          publicClient,
          walletClient: luWallet,
          registry,
          batchId,
          saltedLeafHashes: slice,
        });
        const gas = Number(tx.gasUsed);
        operations.push({
          operation: `revokeCredentialsBatch (k=${k})`,
          actor: "Active University",
          count: k,
          gasUsed: gas,
          gasPerItem: round(gas / k, 2),
          notes: "Amortizes base 21k tx cost across k revocations",
        });
      }

      // Register new institution
      const regInstHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "registerInstitution",
        args: ["0x0000000000000000000000000000000000001234", "Liepaja University"],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      const regInstRcpt = await publicClient.waitForTransactionReceipt({ hash: regInstHash });
      operations.push({
        operation: "registerInstitution",
        actor: "Accreditation Authority (LV)",
        count: 1,
        gasUsed: Number(regInstRcpt.gasUsed),
        gasPerItem: Number(regInstRcpt.gasUsed),
        notes: "Country-scoped onboarding",
      });

      // Rotate institution key
      const rotHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "rotateInstitutionKey",
        args: [BigInt(manifest.universityOfLatviaId), manifest.luBackupKey as Address],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      const rotRcpt = await publicClient.waitForTransactionReceipt({ hash: rotHash });
      operations.push({
        operation: "rotateInstitutionKey",
        actor: "Accreditation Authority (LV)",
        count: 1,
        gasUsed: Number(rotRcpt.gasUsed),
        gasPerItem: Number(rotRcpt.gasUsed),
        notes: "Preserves institutionId & historical batch control",
      });

      // Suspend institution
      const suspHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "suspendInstitution",
        args: [BigInt(manifest.universityOfLatviaId)],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      const suspRcpt = await publicClient.waitForTransactionReceipt({ hash: suspHash });
      operations.push({
        operation: "suspendInstitution",
        actor: "Accreditation Authority (LV)",
        count: 1,
        gasUsed: Number(suspRcpt.gasUsed),
        gasPerItem: Number(suspRcpt.gasUsed),
        notes: "Blocks new batches & key revocations; keeps history valid",
      });

      // Authority fallback revocation while suspended
      const authRevHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "authorityRevokeCredential",
        args: [BigInt(batchId), leaves[63]!],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      const authRevRcpt = await publicClient.waitForTransactionReceipt({ hash: authRevHash });
      operations.push({
        operation: "authorityRevokeCredential",
        actor: "Accreditation Authority (LV)",
        count: 1,
        gasUsed: Number(authRevRcpt.gasUsed),
        gasPerItem: Number(authRevRcpt.gasUsed),
        notes: "Fallback revocation while issuing university is suspended",
      });

      // Emergency batch invalidation
      const invHash = await aicWallet.writeContract({
        address: registry,
        abi: credentialRegistryAbi,
        functionName: "invalidateBatch",
        args: [BigInt(batchId), "Compromised key emergency invalidation"],
        account: aicAccount,
        chain: aicWallet.chain,
      });
      const invRcpt = await publicClient.waitForTransactionReceipt({ hash: invHash });
      operations.push({
        operation: "invalidateBatch",
        actor: "Accreditation Authority (LV)",
        count: 1,
        gasUsed: Number(invRcpt.gasUsed),
        gasPerItem: Number(invRcpt.gasUsed),
        notes: "Retroactively invalidates compromised batch",
      });
    } finally {
      await testClient.revert({ id: snap });
    }
  }

  // ---------------------------------------------------------------------------
  // G3: verifyCredential estimateGas across proof depths 0..16 (N=1..65,536)
  // ---------------------------------------------------------------------------
  const verifyDepth: GasVerifyDepthRow[] = [];
  {
    const snap = await testClient.snapshot();
    try {
      // Build a single 65,536-leaf chain of synthetic roots for depths 0..16
      // Depth d corresponds to a complete binary tree of size 2^d.
      const rng = createSeededRng("g3-depths");
      const baseLeaf = hashLeafHex(bytesToHex(rng(32)), utf8ToBytes('{"id":"depth-test"}'));
      const siblingPool: Hex32[] = [];
      for (let d = 0; d < 16; d++) {
        siblingPool.push(bytesToHex(rng(32)));
      }

      // Incrementally compute root for each depth d = 0..16
      let currentRoot: Hex32 = baseLeaf;
      const proofSoFar: Hex32[] = [];

      for (let depth = 0; depth <= 16; depth++) {
        const batchSize = 2 ** depth;
        const tx = await anchorBatchOnChain({
          publicClient,
          walletClient: luWallet,
          registry,
          merkleRoot: currentRoot,
          credentialCount: batchSize,
          metadataUri: `depth:${depth}`,
        });

        const callData = encodeFunctionData({
          abi: credentialRegistryAbi,
          functionName: "verifyCredential",
          args: [BigInt(tx.batchId), baseLeaf, [...proofSoFar]],
        });
        const est = await publicClient.estimateGas({
          to: registry,
          data: callData,
        });

        verifyDepth.push({
          batchSize,
          proofDepth: depth,
          estimatedGasEthCall: Number(est),
          txFeeWei: 0,
        });

        if (depth < 16) {
          const sib = siblingPool[depth]!;
          proofSoFar.push(sib);
          // Compute parent matching MerkleProofSHA256.hashPair via buildMerkleTree([currentRoot, sib])
          currentRoot = buildMerkleTree([currentRoot, sib]).rootHex;
        }
      }
    } finally {
      await testClient.revert({ id: snap });
    }
  }

  return { issuance, operations, verifyDepth };
}
