import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { credentialRegistryAbi } from "./abi";
import type { Hex32 } from "./bytes";

export const CONTRACT_VERIFICATION_STATUS = {
  0: "Valid",
  1: "BatchNotFound",
  2: "BatchInvalidated",
  3: "InvalidProof",
  4: "Revoked",
} as const;

export type ContractVerificationStatus =
  (typeof CONTRACT_VERIFICATION_STATUS)[keyof typeof CONTRACT_VERIFICATION_STATUS];

export interface OnChainVerificationResult {
  valid: boolean;
  status: ContractVerificationStatus;
  institutionId: number;
  institutionName: string;
  countryCode: string;
  institutionCurrentlyActive: boolean;
  anchoredAt: number;
  revokedAt: number;
}

export interface AnchorBatchTxResult {
  batchId: number;
  txHash: Hex;
  gasUsed: bigint;
  receipt: TransactionReceipt;
}

export interface SimpleTxResult {
  txHash: Hex;
  gasUsed: bigint;
  receipt: TransactionReceipt;
}

export function createLocalChain(chainId = 31337, rpcUrl = "http://127.0.0.1:8545"): Chain {
  return {
    ...foundry,
    id: chainId,
    rpcUrls: {
      default: { http: [rpcUrl] },
    },
  };
}

export function createRegistryPublicClient(rpcUrl: string, chainId = 31337): PublicClient {
  const chain = createLocalChain(chainId, rpcUrl);
  return createPublicClient({
    chain,
    transport: http(rpcUrl),
  });
}

export function createRegistryWalletClient(
  rpcUrl: string,
  privateKey: Hex,
  chainId = 31337,
): { walletClient: WalletClient; account: Account } {
  const chain = createLocalChain(chainId, rpcUrl);
  const account = privateKeyToAccount(privateKey);
  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(rpcUrl),
  });
  return { walletClient, account };
}

export function decodeBytes2Country(hex: Hex): string {
  const clean = hex.slice(2);
  let out = "";
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code !== 0) out += String.fromCharCode(code);
  }
  return out;
}

/**
 * Anchors a Merkle batch root on-chain and reads the emitted `BatchAnchored` event
 * to determine the authoritative `batchId`.
 */
export async function anchorBatchOnChain(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  registry: Address;
  merkleRoot: Hex32;
  credentialCount: number;
  metadataUri: string;
}): Promise<AnchorBatchTxResult> {
  const account = params.walletClient.account;
  if (!account) throw new Error("WalletClient must have an account attached");

  const txHash = await params.walletClient.writeContract({
    address: params.registry,
    abi: credentialRegistryAbi,
    functionName: "registerBatch",
    args: [params.merkleRoot, params.credentialCount, params.metadataUri],
    account,
    chain: params.walletClient.chain,
  });

  const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });

  let batchId: number | null = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== params.registry.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: credentialRegistryAbi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === "BatchAnchored") {
        batchId = Number(decoded.args.batchId);
        break;
      }
    } catch {
      // Ignore unrelated logs
    }
  }

  if (batchId === null) {
    throw new Error(`BatchAnchored event not found in receipt ${txHash}`);
  }

  return {
    batchId,
    txHash,
    gasUsed: receipt.gasUsed,
    receipt,
  };
}

export async function revokeCredentialOnChain(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  registry: Address;
  batchId: number;
  saltedLeafHash: Hex32;
}): Promise<SimpleTxResult> {
  const account = params.walletClient.account;
  if (!account) throw new Error("WalletClient must have an account attached");

  const txHash = await params.walletClient.writeContract({
    address: params.registry,
    abi: credentialRegistryAbi,
    functionName: "revokeCredential",
    args: [BigInt(params.batchId), params.saltedLeafHash],
    account,
    chain: params.walletClient.chain,
  });
  const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, gasUsed: receipt.gasUsed, receipt };
}

export async function revokeCredentialsBatchOnChain(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  registry: Address;
  batchId: number;
  saltedLeafHashes: readonly Hex32[];
}): Promise<SimpleTxResult> {
  const account = params.walletClient.account;
  if (!account) throw new Error("WalletClient must have an account attached");

  const txHash = await params.walletClient.writeContract({
    address: params.registry,
    abi: credentialRegistryAbi,
    functionName: "revokeCredentialsBatch",
    args: [BigInt(params.batchId), [...params.saltedLeafHashes]],
    account,
    chain: params.walletClient.chain,
  });
  const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, gasUsed: receipt.gasUsed, receipt };
}

export async function verifyOnChain(params: {
  publicClient: PublicClient;
  registry: Address;
  batchId: number;
  saltedLeafHash: Hex32;
  merkleProof: readonly Hex32[];
}): Promise<OnChainVerificationResult> {
  const raw = await params.publicClient.readContract({
    address: params.registry,
    abi: credentialRegistryAbi,
    functionName: "verifyCredential",
    args: [BigInt(params.batchId), params.saltedLeafHash, [...params.merkleProof]],
  });

  const statusKey = raw.status as keyof typeof CONTRACT_VERIFICATION_STATUS;
  return {
    valid: raw.valid,
    status: CONTRACT_VERIFICATION_STATUS[statusKey] ?? "InvalidProof",
    institutionId: Number(raw.institutionId),
    institutionName: raw.institutionName,
    countryCode: decodeBytes2Country(raw.countryCode),
    institutionCurrentlyActive: raw.institutionCurrentlyActive,
    anchoredAt: Number(raw.anchoredAt),
    revokedAt: Number(raw.revokedAt),
  };
}
