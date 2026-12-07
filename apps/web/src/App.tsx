import React, { useState } from "react";
import { useApp, type ActiveTab } from "./lib/appContext";
import { BenchmarksView } from "./views/BenchmarksView";
import { GovernanceView } from "./views/GovernanceView";
import { IssuerView } from "./views/IssuerView";
import { VerifierView } from "./views/VerifierView";

const TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: "verifier", label: "1. Public Browser Verifier" },
  { id: "issuer", label: "2. University Issuer Portal" },
  { id: "governance", label: "3. Consortium & Authority Governance" },
  { id: "benchmarks", label: "4. Benchmarks & Baseline Comparison" },
];

export function App() {
  const {
    manifest,
    loading,
    initError,
    roles,
    selectedRoleId,
    setSelectedRoleId,
    externalWalletAddress,
    useExternalWallet,
    connectBrowserWallet,
    disconnectBrowserWallet,
    paused,
    batches,
    institutions,
    activeTab,
    setActiveTab,
    refreshChainState,
  } = useApp();

  const [walletError, setWalletError] = useState<string | null>(null);

  const handleConnectWallet = async () => {
    setWalletError(null);
    try {
      await connectBrowserWallet();
    } catch (err) {
      setWalletError((err as Error).message);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <h1>Blockchain Verification of Academic Credentials</h1>
            <p>
              University of Latvia · DatZM029 · Batch Merkle Anchoring &amp; On-Chain Revocation
              Prototype
            </p>
          </div>

          <div className="role-bar">
            {useExternalWallet && externalWalletAddress ? (
              <>
                <span className="badge badge-teal">
                  Wallet: {externalWalletAddress.slice(0, 6)}…{externalWalletAddress.slice(-4)}
                </span>
                <button className="btn btn-secondary btn-sm" onClick={disconnectBrowserWallet}>
                  Use Local Demo Roles
                </button>
              </>
            ) : (
              <>
                <label htmlFor="role-select">Demo Role</label>
                <select
                  id="role-select"
                  className="role-select"
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  disabled={roles.length === 0}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-secondary btn-sm"
                  title="Optional: connect MetaMask / EIP-1193 browser wallet (e.g. for Sepolia)"
                  onClick={handleConnectWallet}
                >
                  Connect Wallet
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="status-ribbon">
        <div className="status-ribbon-inner">
          <div className="status-items">
            <span>
              <strong>Network:</strong> Local Anvil (Chain {manifest?.chainId ?? "—"})
            </span>
            <span>
              <strong>Registry:</strong>{" "}
              <span className="mono">
                {manifest ? `${manifest.credentialRegistry.slice(0, 10)}…${manifest.credentialRegistry.slice(-6)}` : "—"}
              </span>
            </span>
            <span>
              <strong>Institutions:</strong> {institutions.length} · <strong>Batches:</strong>{" "}
              {batches.length}
            </span>
            {paused && <span className="badge badge-amber">WRITES PAUSED (Data Act Art. 36)</span>}
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => refreshChainState()}
            disabled={!manifest}
          >
            Refresh Chain State
          </button>
        </div>
      </div>

      <nav className="tabs-wrap">
        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab-btn ${activeTab === t.id ? "active" : ""}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="main">
        {walletError && <div className="alert alert-warning">{walletError}</div>}

        {loading && <div className="card">Connecting to local Anvil registry…</div>}

        {initError && (
          <div className="alert alert-error">
            <strong>Initialization error:</strong> {initError}
          </div>
        )}

        {!loading && manifest && (
          <>
            {activeTab === "verifier" && <VerifierView />}
            {activeTab === "issuer" && <IssuerView />}
            {activeTab === "governance" && <GovernanceView />}
            {activeTab === "benchmarks" && <BenchmarksView />}
          </>
        )}
      </main>

      <footer className="footer">
        Zero-backend client-side prototype · All credential payloads &amp; salts stay off-chain ·
        Synthetic student data only (GDPR-compliant evaluation).
      </footer>
    </div>
  );
}
