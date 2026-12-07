import React, { useMemo, useState } from "react";
import {
  anchorBatchOnChain,
  buildBatch,
  createCredential,
  finalizePackages,
  generateSyntheticCohort,
  revokeCredentialOnChain,
  revokeCredentialsBatchOnChain,
  type AnchoredCredentialPackage,
  type BuiltBatch,
  type CredentialPayload,
  type Hex32,
} from "@lu-bc/core";
import type { Address } from "viem";
import { useApp } from "../lib/appContext";
import { renderDiplomaPdfInBrowser, triggerBrowserDownload } from "../lib/browserPdf";
import { decodeContractError } from "../lib/errorDecoder";

const COHORT_SIZES = [1, 4, 16, 64, 256, 1024] as const;

export function IssuerView() {
  const {
    manifest,
    publicClient,
    selectedRole,
    setSelectedRoleId,
    useExternalWallet,
    getActiveWalletClient,
    institutions,
    batches,
    paused,
    refreshChainState,
    sessionPackages,
    addSessionPackages,
    openInVerifier,
  } = useApp();

  const [cohortSize, setCohortSize] = useState<number>(16);
  const [seed, setSeed] = useState<number>(20261019);
  const [includeCustom, setIncludeCustom] = useState<boolean>(false);
  const [customName, setCustomName] = useState("Līga Bērziņa");
  const [customAward, setCustomAward] = useState("Master of Science in Computer Science");
  const [customProgramme, setCustomProgramme] = useState("Computer Science");
  const [customEqf, setCustomEqf] = useState<number>(7);
  const [impersonateLu, setImpersonateLu] = useState<boolean>(false);

  const [pendingBuilt, setPendingBuilt] = useState<{
    batch: BuiltBatch;
    buildMs: number;
    drafts: CredentialPayload[];
    claimedInstitutionName: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const [selectedForBatchRevoke, setSelectedForBatchRevoke] = useState<Record<string, boolean>>({});
  const [manualRevokeBatchId, setManualRevokeBatchId] = useState<string>("1");
  const [manualRevokeLeaf, setManualRevokeLeaf] = useState<string>("");

  const activeInst = useMemo(() => {
    if (!selectedRole?.address) return null;
    const addr = selectedRole.address.toLowerCase();
    return institutions.find((i) => i.activeKey.toLowerCase() === addr) ?? null;
  }, [institutions, selectedRole]);

  const handleBuildOffChain = () => {
    if (!manifest) return;
    setStatusMsg(null);
    const targetInstId = impersonateLu
      ? manifest.universityOfLatviaId
      : (activeInst?.id ?? selectedRole?.institutionId ?? manifest.universityOfLatviaId);
    const targetInstName = impersonateLu
      ? "University of Latvia"
      : (activeInst?.name ?? "University of Latvia");

    const t0 = performance.now();
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry,
      institutionId: targetInstId,
      institutionName: targetInstName,
      size: cohortSize,
      seed,
    });

    if (includeCustom && customName.trim()) {
      drafts[0] = createCredential({
        chainId: manifest.chainId,
        registry: manifest.credentialRegistry,
        institutionId: targetInstId,
        institutionName: targetInstName,
        recipientName: customName.trim(),
        achievement: {
          award: customAward.trim() || "Master of Science",
          programme: customProgramme.trim() || "Computer Science",
          eqfLevel: customEqf,
        },
        validFrom: "2026-06-20T00:00:00Z",
        syntheticData: true,
      });
    }

    const built = buildBatch(drafts);
    const buildMs = Math.round((performance.now() - t0) * 100) / 100;
    setPendingBuilt({ batch: built, buildMs, drafts, claimedInstitutionName: targetInstName });
  };

  const handleAnchorOnChain = async () => {
    if (!manifest || !publicClient || !pendingBuilt) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const walletClient = await getActiveWalletClient();
      const tx = await anchorBatchOnChain({
        publicClient,
        walletClient,
        registry: manifest.credentialRegistry as Address,
        merkleRoot: pendingBuilt.batch.rootHex,
        credentialCount: pendingBuilt.drafts.length,
        metadataUri: `cohort:${activeInst?.countryCode ?? "DEMO"}-${new Date().getFullYear()}-n${pendingBuilt.drafts.length}`,
      });

      const packages = finalizePackages(pendingBuilt.batch, {
        chainId: manifest.chainId,
        registry: manifest.credentialRegistry as Address,
        batchId: tx.batchId,
      });

      // Keep up to 100 sample packages in browser session UI (large 1,024 cohorts stay snappy)
      addSessionPackages(packages.slice(0, 100));
      await refreshChainState();

      const gasPerCred = (Number(tx.gasUsed) / pendingBuilt.drafts.length).toFixed(1);
      setStatusMsg({
        type: "success",
        text: `Anchored Batch #${tx.batchId} (${pendingBuilt.drafts.length} credentials) in 1 tx · Gas used: ${tx.gasUsed.toLocaleString()} (${gasPerCred} gas/diploma) · Tx: ${tx.txHash.slice(0, 14)}…`,
      });
      setPendingBuilt(null);
    } catch (err) {
      setStatusMsg({ type: "error", text: decodeContractError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async (pkg: AnchoredCredentialPackage) => {
    setPdfBusyId(pkg.id);
    setStatusMsg(null);
    try {
      const pdfBytes = await renderDiplomaPdfInBrowser(pkg);
      const safeName = pkg.credentialSubject.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      triggerBrowserDownload(
        pdfBytes,
        `diploma-batch${pkg.proof.batchId}-${safeName || "graduate"}.pdf`,
        "application/pdf",
      );
    } catch (err) {
      setStatusMsg({ type: "error", text: `PDF rendering failed: ${(err as Error).message}` });
    } finally {
      setPdfBusyId(null);
    }
  };

  const handleRevokeSingle = async (batchId: number, leafHash: Hex32) => {
    if (!manifest || !publicClient) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const walletClient = await getActiveWalletClient();
      const tx = await revokeCredentialOnChain({
        publicClient,
        walletClient,
        registry: manifest.credentialRegistry as Address,
        batchId,
        saltedLeafHash: leafHash,
      });
      await refreshChainState();
      setStatusMsg({
        type: "success",
        text: `Revoked credential in Batch #${batchId} (${leafHash.slice(0, 14)}…) · Gas used: ${tx.gasUsed.toLocaleString()}`,
      });
    } catch (err) {
      setStatusMsg({ type: "error", text: decodeContractError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleBatchRevokeSelected = async () => {
    if (!manifest || !publicClient) return;
    const chosen = sessionPackages.filter((p) => selectedForBatchRevoke[p.id]);
    if (chosen.length === 0) return;

    const batchId = chosen[0]!.proof.batchId;
    if (chosen.some((p) => p.proof.batchId !== batchId)) {
      setStatusMsg({
        type: "error",
        text: "Batch revocation operates on credentials within a single batchId. Select credentials from the same batch.",
      });
      return;
    }

    setBusy(true);
    setStatusMsg(null);
    try {
      const walletClient = await getActiveWalletClient();
      const tx = await revokeCredentialsBatchOnChain({
        publicClient,
        walletClient,
        registry: manifest.credentialRegistry as Address,
        batchId,
        saltedLeafHashes: chosen.map((p) => p.proof.leafHash as Hex32),
      });
      setSelectedForBatchRevoke({});
      await refreshChainState();
      setStatusMsg({
        type: "success",
        text: `Batch-revoked ${chosen.length} credentials in Batch #${batchId} · Gas used: ${tx.gasUsed.toLocaleString()} (${(Number(tx.gasUsed) / chosen.length).toFixed(0)} gas/item)`,
      });
    } catch (err) {
      setStatusMsg({ type: "error", text: decodeContractError(err) });
    } finally {
      setBusy(false);
    }
  };

  const selectedRevokeCount = Object.values(selectedForBatchRevoke).filter(Boolean).length;

  return (
    <div>
      <div className="section-header">
        <div>
          <h2>University Issuer Portal</h2>
          <p>
            Build an off-chain graduating cohort with 256-bit random salts and domain-separated
            SHA-256 Merkle proofs, then anchor a single 32-byte Merkle root on-chain.
          </p>
        </div>
        {!useExternalWallet && selectedRole?.category !== "issuer" && (
          <button className="btn btn-teal btn-sm" onClick={() => setSelectedRoleId("lu")}>
            Switch Role to University of Latvia
          </button>
        )}
      </div>

      {/* Active Signing Identity Banner */}
      <div className={`alert ${activeInst?.active ? "alert-info" : "alert-warning"}`}>
        <strong>Active Signer: </strong>
        {useExternalWallet
          ? "External Browser Wallet"
          : `${selectedRole?.label ?? "None"}`}{" "}
        {activeInst ? (
          <>
            — Linked to <strong>{activeInst.name}</strong> ({activeInst.countryCode}, ID #
            {activeInst.id}) · Status:{" "}
            <strong>{activeInst.active ? "Active" : "SUSPENDED (writes blocked)"}</strong>
          </>
        ) : (
          "— Not currently assigned as an active institution key (transactions will revert as expected for negative testing)."
        )}
        {paused && " · REGISTRY IS PAUSED (Data Act Art. 36)."}
      </div>

      {statusMsg && (
        <div className={`alert ${statusMsg.type === "success" ? "alert-success" : "alert-error"}`}>
          {statusMsg.text}
        </div>
      )}

      {/* Step 1: Build & Anchor Cohort */}
      <div className="card">
        <h3>1. Generate Graduating Cohort &amp; Anchor Batch Root</h3>
        <div className="form-grid">
          <div className="field">
            <label>Cohort Size (N)</label>
            <select
              value={cohortSize}
              onChange={(e) => setCohortSize(Number(e.target.value))}
            >
              {COHORT_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} {n === 1 ? "graduate" : "graduates"} (proof depth{" "}
                  {n === 1 ? 0 : Math.ceil(Math.log2(n))})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Synthetic Seed</label>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
            />
          </div>
        </div>

        <div className="btn-row" style={{ marginBottom: 12 }}>
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={includeCustom}
              onChange={(e) => setIncludeCustom(e.target.checked)}
            />
            Customize Graduate #1 (live demo)
          </label>
          {activeInst && activeInst.id !== manifest?.universityOfLatviaId && (
            <label className="toggle-label" style={{ marginLeft: 12 }}>
              <input
                type="checkbox"
                checked={impersonateLu}
                onChange={(e) => setImpersonateLu(e.target.checked)}
              />
              Demo Attack: Claim issuer = University of Latvia (tests IssuerMismatch)
            </label>
          )}
        </div>

        {includeCustom && (
          <div className="form-grid">
            <div className="field">
              <label>Graduate Name (Latvian UTF-8 supported)</label>
              <input value={customName} onChange={(e) => setCustomName(e.target.value)} />
            </div>
            <div className="field">
              <label>Award</label>
              <input value={customAward} onChange={(e) => setCustomAward(e.target.value)} />
            </div>
            <div className="field">
              <label>Study Programme</label>
              <input value={customProgramme} onChange={(e) => setCustomProgramme(e.target.value)} />
            </div>
            <div className="field">
              <label>EQF Level</label>
              <select value={customEqf} onChange={(e) => setCustomEqf(Number(e.target.value))}>
                <option value={6}>EQF 6 (Bachelor)</option>
                <option value={7}>EQF 7 (Master)</option>
                <option value={8}>EQF 8 (Doctorate)</option>
              </select>
            </div>
          </div>
        )}

        <div className="btn-row">
          <button className="btn btn-secondary" onClick={handleBuildOffChain}>
            Step A: Build Off-Chain Merkle Tree
          </button>
          <button
            className="btn btn-primary"
            disabled={!pendingBuilt || busy}
            onClick={handleAnchorOnChain}
          >
            {busy ? "Anchoring…" : "Step B: Anchor Merkle Root On-Chain (1 Tx)"}
          </button>
        </div>

        {pendingBuilt && (
          <div className="alert alert-info" style={{ marginTop: 14, marginBottom: 0 }}>
            <div className="btn-row" style={{ marginBottom: 6 }}>
              <span className="badge badge-teal">0 bytes of student PII sent on-chain</span>
              <span className="badge badge-navy">
                Built {pendingBuilt.drafts.length.toLocaleString()} salted leaves in{" "}
                {pendingBuilt.buildMs} ms
              </span>
              <span className="badge badge-navy">
                Proof depth: {pendingBuilt.batch.entries[0]?.merkleProof.length ?? 0} hashes
              </span>
            </div>
            <div className="mono">
              <strong>Merkle Root:</strong> {pendingBuilt.batch.rootHex}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Session Graduate Packages */}
      <div className="card">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              2. Issued Graduate Packages (Off-Chain Session Store · {sessionPackages.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
              Download a graduate&apos;s JSON or Latvian-font PDF (with embedded{" "}
              <span className="mono">credential.json</span>), send to the browser verifier, or
              revoke by salted hash.
            </p>
          </div>
          {selectedRevokeCount > 0 && (
            <button
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={handleBatchRevokeSelected}
            >
              Batch Revoke Selected ({selectedRevokeCount})
            </button>
          )}
        </div>

        {sessionPackages.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.86rem", margin: 0 }}>
            Build and anchor a batch above to generate graduate packages here.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 28 }}></th>
                  <th>Batch</th>
                  <th>Graduate</th>
                  <th>Award</th>
                  <th>Salted Leaf Hash</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sessionPackages.slice(0, 25).map((pkg) => (
                  <tr key={pkg.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedForBatchRevoke[pkg.id])}
                        onChange={(e) =>
                          setSelectedForBatchRevoke((prev) => ({
                            ...prev,
                            [pkg.id]: e.target.checked,
                          }))
                        }
                      />
                    </td>
                    <td>
                      <span className="badge badge-navy">#{pkg.proof.batchId}</span>
                    </td>
                    <td>
                      <strong>{pkg.credentialSubject.name}</strong>
                      <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        {pkg.issuer.name}
                      </div>
                    </td>
                    <td>{pkg.credentialSubject.achievement.award}</td>
                    <td className="mono">{pkg.proof.leafHash.slice(0, 14)}…</td>
                    <td>
                      <div className="btn-row">
                        <button
                          className="btn btn-teal btn-sm"
                          onClick={() => openInVerifier(pkg)}
                        >
                          Verify
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            triggerBrowserDownload(
                              JSON.stringify(pkg, null, 2),
                              `credential-batch${pkg.proof.batchId}-${pkg.id.slice(-8)}.json`,
                              "application/json",
                            )
                          }
                        >
                          JSON
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          disabled={pdfBusyId === pkg.id}
                          onClick={() => handleDownloadPdf(pkg)}
                        >
                          {pdfBusyId === pkg.id ? "PDF…" : "PDF"}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={busy}
                          onClick={() =>
                            handleRevokeSingle(pkg.proof.batchId, pkg.proof.leafHash as Hex32)
                          }
                        >
                          Revoke
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Step 3: On-Chain Batches & Manual Revocation */}
      <div className="grid-2">
        <div className="card">
          <h3>3. On-Chain Anchored Batches ({batches.length})</h3>
          {batches.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: "0.86rem", margin: 0 }}>
              No batches anchored yet on this Anvil instance.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Institution</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Merkle Root</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const inst = institutions.find((i) => i.id === b.institutionId);
                    return (
                      <tr key={b.batchId}>
                        <td>#{b.batchId}</td>
                        <td>{inst ? `${inst.name} (${inst.countryCode})` : `#${b.institutionId}`}</td>
                        <td>{b.credentialCount.toLocaleString()}</td>
                        <td>
                          {b.invalidated ? (
                            <span className="badge badge-red">Invalidated</span>
                          ) : (
                            <span className="badge badge-green">Active</span>
                          )}
                        </td>
                        <td className="mono">{b.merkleRoot.slice(0, 14)}…</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3>Manual Revocation by Salted Hash</h3>
          <p style={{ fontSize: "0.84rem", color: "var(--muted)", marginTop: 0 }}>
            Demonstrate scoped revocation (or switch to RTU and try revoking LU&apos;s batch to
            observe <span className="mono">ForbiddenBatchAccess</span>).
          </p>
          <div className="form-grid">
            <div className="field">
              <label>Batch ID</label>
              <input
                type="number"
                value={manualRevokeBatchId}
                onChange={(e) => setManualRevokeBatchId(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Salted Leaf Hash (0x…)</label>
              <input
                placeholder="0x…"
                value={manualRevokeLeaf}
                onChange={(e) => setManualRevokeLeaf(e.target.value)}
              />
            </div>
          </div>
          <button
            className="btn btn-danger"
            disabled={busy || !manualRevokeLeaf.startsWith("0x")}
            onClick={() =>
              handleRevokeSingle(Number(manualRevokeBatchId), manualRevokeLeaf.trim() as Hex32)
            }
          >
            Revoke Salted Hash On-Chain
          </button>
        </div>
      </div>
    </div>
  );
}
