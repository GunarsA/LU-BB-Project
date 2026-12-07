import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  consortiumMultiSigAbi,
  createLocalChain,
  createRegistryPublicClient,
  createRegistryWalletClient,
  credentialRegistryAbi,
  decodeBytes2Country,
  parseDeploymentManifest,
  type AnchoredCredentialPackage,
  type DeploymentManifest,
} from "@lu-bc/core";
import {
  createWalletClient,
  custom,
  type Address,
  type PublicClient,
  type WalletClient,
} from "viem";
import { buildDemoRoles, type DemoRole } from "./demoRoles";

export interface OnChainAuthority {
  address: Address;
  countryCode: string;
  name: string;
  active: boolean;
  registeredAt: number;
  suspendedAt: number;
}

export interface OnChainInstitution {
  id: number;
  countryCode: string;
  accreditedBy: Address;
  activeKey: Address;
  name: string;
  active: boolean;
  registeredAt: number;
  suspendedAt: number;
  batchIds: number[];
}

export interface OnChainBatch {
  batchId: number;
  institutionId: number;
  anchoredByKey: Address;
  merkleRoot: `0x${string}`;
  anchoredAt: number;
  credentialCount: number;
  invalidated: boolean;
  invalidatedAt: number;
  invalidationReason: string;
  metadataUri: string;
}

export interface OnChainProposal {
  id: number;
  target: Address;
  data: `0x${string}`;
  description: string;
  approvalCount: number;
  executed: boolean;
}

export type ActiveTab = "verifier" | "issuer" | "governance" | "benchmarks";

interface AppContextValue {
  manifest: DeploymentManifest | null;
  loading: boolean;
  initError: string | null;
  rpcUrl: string;
  publicClient: PublicClient | null;
  roles: DemoRole[];
  selectedRoleId: string;
  selectedRole: DemoRole | null;
  setSelectedRoleId: (id: string) => void;
  externalWalletAddress: Address | null;
  useExternalWallet: boolean;
  connectBrowserWallet: () => Promise<void>;
  disconnectBrowserWallet: () => void;
  getActiveWalletClient: () => Promise<WalletClient>;
  paused: boolean;
  signers: Address[];
  threshold: number;
  authorities: OnChainAuthority[];
  institutions: OnChainInstitution[];
  batches: OnChainBatch[];
  proposals: OnChainProposal[];
  refreshChainState: () => Promise<void>;
  sessionPackages: AnchoredCredentialPackage[];
  addSessionPackages: (pkgs: AnchoredCredentialPackage[]) => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  pendingVerifierPackage: AnchoredCredentialPackage | null;
  openInVerifier: (pkg: AnchoredCredentialPackage) => void;
  clearPendingVerifierPackage: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function storageKey(manifest: DeploymentManifest): string {
  return `lu-bc:packages:${manifest.chainId}:${manifest.credentialRegistry.toLowerCase()}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [manifest, setManifest] = useState<DeploymentManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [selectedRoleId, setSelectedRoleId] = useState("verifier");
  const [externalWalletAddress, setExternalWalletAddress] = useState<Address | null>(null);
  const [useExternalWallet, setUseExternalWallet] = useState(false);

  const [paused, setPaused] = useState(false);
  const [signers, setSigners] = useState<Address[]>([]);
  const [threshold, setThreshold] = useState(2);
  const [authorities, setAuthorities] = useState<OnChainAuthority[]>([]);
  const [institutions, setInstitutions] = useState<OnChainInstitution[]>([]);
  const [batches, setBatches] = useState<OnChainBatch[]>([]);
  const [proposals, setProposals] = useState<OnChainProposal[]>([]);

  const [sessionPackages, setSessionPackages] = useState<AnchoredCredentialPackage[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("verifier");
  const [pendingVerifierPackage, setPendingVerifierPackage] =
    useState<AnchoredCredentialPackage | null>(null);

  const rpcUrl = useMemo(() => {
    if (typeof window === "undefined") return "http://127.0.0.1:8545";
    return `${window.location.origin}/rpc`;
  }, []);

  const publicClient = useMemo(() => {
    if (!manifest) return null;
    return createRegistryPublicClient(rpcUrl, manifest.chainId);
  }, [manifest, rpcUrl]);

  const roles = useMemo(() => (manifest ? buildDemoRoles(manifest) : []), [manifest]);
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId],
  );

  // Load /deployments/local.json on startup
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/deployments/local.json", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(
            `Could not load /deployments/local.json (HTTP ${res.status}). Start Anvil & deploy-local first via 'docker compose up'.`,
          );
        }
        const parsed = parseDeploymentManifest(await res.json());
        if (!cancelled) {
          setManifest(parsed);
          setInitError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setInitError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshChainState = useCallback(async () => {
    if (!manifest || !publicClient) return;
    const registryAddr = manifest.credentialRegistry as Address;
    const multiSigAddr = manifest.consortiumMultiSig as Address;

    const [isPaused, signerList, thresh, authAddrs, instCount, batchCount, propCount] =
      await Promise.all([
        publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "paused",
        }),
        publicClient.readContract({
          address: multiSigAddr,
          abi: consortiumMultiSigAbi,
          functionName: "getSigners",
        }),
        publicClient.readContract({
          address: multiSigAddr,
          abi: consortiumMultiSigAbi,
          functionName: "threshold",
        }),
        publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "getAuthorities",
        }),
        publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "getInstitutionCount",
        }),
        publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "getBatchCount",
        }),
        publicClient.readContract({
          address: multiSigAddr,
          abi: consortiumMultiSigAbi,
          functionName: "proposalCount",
        }),
      ]);

    const authDetails = await Promise.all(
      authAddrs.map(async (addr) => {
        const a = await publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "getAuthority",
          args: [addr],
        });
        return {
          address: addr,
          countryCode: decodeBytes2Country(a.countryCode),
          name: a.name,
          active: a.active,
          registeredAt: Number(a.registeredAt),
          suspendedAt: Number(a.suspendedAt),
        } satisfies OnChainAuthority;
      }),
    );

    const instIds = Array.from({ length: Number(instCount) }, (_, i) => i + 1);
    const instDetails = await Promise.all(
      instIds.map(async (id) => {
        const [inst, bIds] = await Promise.all([
          publicClient.readContract({
            address: registryAddr,
            abi: credentialRegistryAbi,
            functionName: "getInstitution",
            args: [BigInt(id)],
          }),
          publicClient.readContract({
            address: registryAddr,
            abi: credentialRegistryAbi,
            functionName: "getInstitutionBatches",
            args: [BigInt(id)],
          }),
        ]);
        return {
          id: Number(inst.id),
          countryCode: decodeBytes2Country(inst.countryCode),
          accreditedBy: inst.accreditedBy,
          activeKey: inst.activeKey,
          name: inst.name,
          active: inst.active,
          registeredAt: Number(inst.registeredAt),
          suspendedAt: Number(inst.suspendedAt),
          batchIds: bIds.map((b) => Number(b)),
        } satisfies OnChainInstitution;
      }),
    );

    const bIds = Array.from({ length: Number(batchCount) }, (_, i) => i + 1);
    const batchDetails = await Promise.all(
      bIds.map(async (id) => {
        const b = await publicClient.readContract({
          address: registryAddr,
          abi: credentialRegistryAbi,
          functionName: "getBatch",
          args: [BigInt(id)],
        });
        return {
          batchId: Number(b.batchId),
          institutionId: Number(b.institutionId),
          anchoredByKey: b.anchoredByKey,
          merkleRoot: b.merkleRoot,
          anchoredAt: Number(b.anchoredAt),
          credentialCount: Number(b.credentialCount),
          invalidated: b.invalidated,
          invalidatedAt: Number(b.invalidatedAt),
          invalidationReason: b.invalidationReason,
          metadataUri: b.metadataUri,
        } satisfies OnChainBatch;
      }),
    );

    const pIds = Array.from({ length: Number(propCount) }, (_, i) => i + 1);
    const propDetails = await Promise.all(
      pIds.map(async (id) => {
        const p = await publicClient.readContract({
          address: multiSigAddr,
          abi: consortiumMultiSigAbi,
          functionName: "getProposal",
          args: [BigInt(id)],
        });
        return {
          id,
          target: p.target,
          data: p.data,
          description: p.description,
          approvalCount: Number(p.approvalCount),
          executed: p.executed,
        } satisfies OnChainProposal;
      }),
    );

    setPaused(isPaused);
    setSigners([...signerList]);
    setThreshold(Number(thresh));
    setAuthorities(authDetails);
    setInstitutions(instDetails);
    setBatches(batchDetails);
    setProposals(propDetails);

    // Hydrate / prune localStorage session packages against live on-chain batchCount
    try {
      const savedRaw = localStorage.getItem(storageKey(manifest));
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as AnchoredCredentialPackage[];
        const validOnes = saved.filter((p) => p.proof.batchId <= Number(batchCount));
        if (validOnes.length !== saved.length) {
          localStorage.setItem(storageKey(manifest), JSON.stringify(validOnes));
        }
        setSessionPackages(validOnes);
      }
    } catch {
      // Ignore storage read errors
    }
  }, [manifest, publicClient]);

  useEffect(() => {
    if (manifest && publicClient) {
      refreshChainState().catch((err) => {
        setInitError(`Connected to manifest, but RPC query failed: ${(err as Error).message}`);
      });
    }
  }, [manifest, publicClient, refreshChainState]);

  const addSessionPackages = useCallback(
    (pkgs: AnchoredCredentialPackage[]) => {
      setSessionPackages((prev) => {
        const next = [...pkgs, ...prev].slice(0, 200);
        if (manifest) {
          try {
            localStorage.setItem(storageKey(manifest), JSON.stringify(next));
          } catch {
            // Ignore quota errors on large batches
          }
        }
        return next;
      });
    },
    [manifest],
  );

  const connectBrowserWallet = useCallback(async () => {
    const eth = (window as unknown as { ethereum?: { request: (a: { method: string }) => Promise<string[]> } }).ethereum;
    if (!eth) {
      throw new Error("No browser wallet (MetaMask / EIP-1193) detected in this browser.");
    }
    const accounts = await eth.request({ method: "eth_requestAccounts" });
    if (!accounts[0]) throw new Error("No account authorized by wallet.");
    setExternalWalletAddress(accounts[0] as Address);
    setUseExternalWallet(true);
  }, []);

  const disconnectBrowserWallet = useCallback(() => {
    setExternalWalletAddress(null);
    setUseExternalWallet(false);
  }, []);

  const getActiveWalletClient = useCallback(async (): Promise<WalletClient> => {
    if (!manifest) throw new Error("Deployment manifest not loaded.");
    if (useExternalWallet && externalWalletAddress) {
      const eth = (window as unknown as { ethereum?: Parameters<typeof custom>[0] }).ethereum;
      if (!eth) throw new Error("Browser wallet disconnected.");
      return createWalletClient({
        account: externalWalletAddress,
        chain: createLocalChain(manifest.chainId, rpcUrl),
        transport: custom(eth),
      });
    }
    if (!selectedRole?.privateKey) {
      throw new Error(
        "Current role is Public Verifier (read-only). Switch to an Issuer, Authority, or Consortium Signer in the top Role Switcher to sign transactions.",
      );
    }
    return createRegistryWalletClient(rpcUrl, selectedRole.privateKey, manifest.chainId)
      .walletClient;
  }, [manifest, useExternalWallet, externalWalletAddress, rpcUrl, selectedRole]);

  const openInVerifier = useCallback((pkg: AnchoredCredentialPackage) => {
    setPendingVerifierPackage(pkg);
    setActiveTab("verifier");
  }, []);

  const clearPendingVerifierPackage = useCallback(() => {
    setPendingVerifierPackage(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        manifest,
        loading,
        initError,
        rpcUrl,
        publicClient,
        roles,
        selectedRoleId,
        selectedRole,
        setSelectedRoleId,
        externalWalletAddress,
        useExternalWallet,
        connectBrowserWallet,
        disconnectBrowserWallet,
        getActiveWalletClient,
        paused,
        signers,
        threshold,
        authorities,
        institutions,
        batches,
        proposals,
        refreshChainState,
        sessionPackages,
        addSessionPackages,
        activeTab,
        setActiveTab,
        pendingVerifierPackage,
        openInVerifier,
        clearPendingVerifierPackage,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
