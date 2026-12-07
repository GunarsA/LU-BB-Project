import React, { useState } from "react";
import { consortiumMultiSigAbi, credentialRegistryAbi, type Hex32 } from "@lu-bc/core";
import { encodeFunctionData, stringToHex, type Address, type Hex } from "viem";
import { useApp } from "../lib/appContext";
import { decodeContractError } from "../lib/errorDecoder";

function toBytes2Country(code: string): Hex {
  const clean = code.trim().toUpperCase().slice(0, 2);
  if (clean.length !== 2) throw new Error("Country code must be 2 ASCII letters (e.g. EE)");
  return stringToHex(clean, { size: 2 });
}

export function GovernanceView() {
  const {
    manifest,
    publicClient,
    selectedRole,
    setSelectedRoleId,
    getActiveWalletClient,
    paused,
    signers,
    threshold,
    authorities,
    institutions,
    batches,
    proposals,
    refreshChainState,
  } = useApp();

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Tier-1 Authority forms
  const [newUniKey, setNewUniKey] = useState("0x0000000000000000000000000000000000002026");
  const [newUniName, setNewUniName] = useState("Riga Stradiņš University");
  const [rotateTargetId, setRotateTargetId] = useState<string>("1");
  const [rotateNewKey, setRotateNewKey] = useState<string>("");
  const [invalidateBatchId, setInvalidateBatchId] = useState<string>("1");
  const [invalidateReason, setInvalidateReason] = useState(
    "Emergency invalidation: compromised key detected",
  );
  const [fallbackBatchId, setFallbackBatchId] = useState<string>("1");
  const [fallbackLeaf, setFallbackLeaf] = useState<string>("");

  // Tier-0 Multi-Sig forms
  const [newAuthAddr, setNewAuthAddr] = useState("0x000000000000000000000000000000000000ee01");
  const [newAuthCountry, setNewAuthCountry] = useState("EE");
  const [newAuthName, setNewAuthName] = useState(
    "Estonian Quality Agency for Education (HAKA)",
  );

  const runTx = async (label: string, fn: () => Promise<Hex>) => {
    if (!publicClient) return;
    setBusy(true);
    setMsg(null);
    try {
      const txHash = await fn();
      const rcpt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      await refreshChainState();
      setMsg({
        type: "success",
        text: `${label} succeeded · Gas used: ${rcpt.gasUsed.toLocaleString()} · Tx: ${txHash.slice(0, 14)}…`,
      });
    } catch (err) {
      setMsg({ type: "error", text: decodeContractError(err) });
    } finally {
      setBusy(false);
    }
  };

  const registryAddr = manifest?.credentialRegistry as Address | undefined;
  const multiSigAddr = manifest?.consortiumMultiSig as Address | undefined;

  return (
    <div>
      <div className="section-header">
        <div>
          <h2>Hierarchical Governance Portal</h2>
          <p>
            Tier-0 <strong>Consortium Multi-Sig ({threshold}-of-{signers.length})</strong> governs
            national accreditation authorities and Data Act Art. 36 emergency pause. Tier-1{" "}
            <strong>Country-Scoped Authorities</strong> manage universities strictly within their
            own country.
          </p>
        </div>
        <div className="btn-row">
          <button className="btn btn-secondary btn-sm" onClick={() => setSelectedRoleId("aic")}>
            Act as AIC (LV)
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setSelectedRoleId("skvc")}>
            Act as SKVC (LT)
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setSelectedRoleId("signer0")}>
            Signer 0
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setSelectedRoleId("signer1")}>
            Signer 1
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert ${msg.type === "success" ? "alert-success" : "alert-error"}`}>
          {msg.text}
        </div>
      )}

      {/* Tier 1: Institutions & Country-Scoped Authority Controls */}
      <div className="card">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              Tier 1 · Accredited Institutions ({institutions.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
              Suspending a university blocks new batches AND key revocations while preserving
              pre-suspension diplomas. Try suspending Vilnius University (LT) while acting as AIC
              (LV) to trigger <span className="mono">CountryScopeMismatch</span>.
            </p>
          </div>
          <span className="badge badge-navy">Active role: {selectedRole?.shortLabel}</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Institution</th>
                <th>Country</th>
                <th>Active Signing Key</th>
                <th>Status</th>
                <th>Batches</th>
                <th>Country-Scoped Actions</th>
              </tr>
            </thead>
            <tbody>
              {institutions.map((inst) => (
                <tr key={inst.id}>
                  <td>#{inst.id}</td>
                  <td>
                    <strong>{inst.name}</strong>
                  </td>
                  <td>
                    <span className="badge badge-teal">{inst.countryCode}</span>
                  </td>
                  <td className="mono">{inst.activeKey.slice(0, 12)}…</td>
                  <td>
                    {inst.active ? (
                      <span className="badge badge-green">Active</span>
                    ) : (
                      <span className="badge badge-amber">Suspended</span>
                    )}
                  </td>
                  <td>{inst.batchIds.length}</td>
                  <td>
                    <div className="btn-row">
                      {inst.active ? (
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={busy || !registryAddr}
                          onClick={() =>
                            runTx(`Suspend ${inst.name}`, async () => {
                              const wc = await getActiveWalletClient();
                              return wc.writeContract({
                                address: registryAddr!,
                                abi: credentialRegistryAbi,
                                functionName: "suspendInstitution",
                                args: [BigInt(inst.id)],
                                account: wc.account!,
                                chain: wc.chain,
                              });
                            })
                          }
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          className="btn btn-teal btn-sm"
                          disabled={busy || !registryAddr}
                          onClick={() =>
                            runTx(`Reinstate ${inst.name}`, async () => {
                              const wc = await getActiveWalletClient();
                              return wc.writeContract({
                                address: registryAddr!,
                                abi: credentialRegistryAbi,
                                functionName: "reinstateInstitution",
                                args: [BigInt(inst.id)],
                                account: wc.account!,
                                chain: wc.chain,
                              });
                            })
                          }
                        >
                          Reinstate
                        </button>
                      )}
                      {inst.id === manifest?.universityOfLatviaId &&
                        inst.activeKey.toLowerCase() !== manifest.luBackupKey.toLowerCase() && (
                          <button
                            className="btn btn-secondary btn-sm"
                            disabled={busy || !registryAddr}
                            onClick={() =>
                              runTx("Rotate LU Key → Backup K2", async () => {
                                const wc = await getActiveWalletClient();
                                return wc.writeContract({
                                  address: registryAddr!,
                                  abi: credentialRegistryAbi,
                                  functionName: "rotateInstitutionKey",
                                  args: [BigInt(inst.id), manifest.luBackupKey as Address],
                                  account: wc.account!,
                                  chain: wc.chain,
                                });
                              })
                            }
                          >
                            Rotate → Backup K2
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Authority Operations Grid */}
      <div className="grid-2">
        <div className="card">
          <h3>Register New University (Country-Scoped)</h3>
          <div className="form-grid">
            <div className="field">
              <label>University Name</label>
              <input value={newUniName} onChange={(e) => setNewUniName(e.target.value)} />
            </div>
            <div className="field">
              <label>Initial Signing Address (0x…)</label>
              <input value={newUniKey} onChange={(e) => setNewUniKey(e.target.value)} />
            </div>
          </div>
          <button
            className="btn btn-primary"
            disabled={busy || !registryAddr}
            onClick={() =>
              runTx(`Register ${newUniName}`, async () => {
                const wc = await getActiveWalletClient();
                return wc.writeContract({
                  address: registryAddr!,
                  abi: credentialRegistryAbi,
                  functionName: "registerInstitution",
                  args: [newUniKey.trim() as Address, newUniName.trim()],
                  account: wc.account!,
                  chain: wc.chain,
                });
              })
            }
          >
            Register Institution
          </button>

          <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "16px 0" }} />

          <h3>Rotate Institution Key</h3>
          <div className="form-grid">
            <div className="field">
              <label>Institution ID</label>
              <input
                type="number"
                value={rotateTargetId}
                onChange={(e) => setRotateTargetId(e.target.value)}
              />
            </div>
            <div className="field">
              <label>New Active Key (0x…)</label>
              <input
                placeholder={manifest?.luBackupKey ?? "0x…"}
                value={rotateNewKey}
                onChange={(e) => setRotateNewKey(e.target.value)}
              />
            </div>
          </div>
          <button
            className="btn btn-secondary"
            disabled={busy || !registryAddr || !rotateNewKey.startsWith("0x")}
            onClick={() =>
              runTx(`Rotate Key for Institution #${rotateTargetId}`, async () => {
                const wc = await getActiveWalletClient();
                return wc.writeContract({
                  address: registryAddr!,
                  abi: credentialRegistryAbi,
                  functionName: "rotateInstitutionKey",
                  args: [BigInt(rotateTargetId), rotateNewKey.trim() as Address],
                  account: wc.account!,
                  chain: wc.chain,
                });
              })
            }
          >
            Rotate Key
          </button>
        </div>

        <div className="card">
          <h3>Emergency Batch Invalidation &amp; Suspended Fallback Revocation</h3>
          <p style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 0 }}>
            If a university key was compromised before detection, its country&apos;s authority can
            retroactively invalidate a specific batch—or revoke a single credential while the
            university is suspended.
          </p>
          <div className="form-grid">
            <div className="field">
              <label>Batch ID ({batches.length} anchored)</label>
              <input
                type="number"
                value={invalidateBatchId}
                onChange={(e) => setInvalidateBatchId(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Invalidation Reason</label>
              <input
                value={invalidateReason}
                onChange={(e) => setInvalidateReason(e.target.value)}
              />
            </div>
          </div>
          <button
            className="btn btn-danger"
            disabled={busy || !registryAddr}
            onClick={() =>
              runTx(`Invalidate Batch #${invalidateBatchId}`, async () => {
                const wc = await getActiveWalletClient();
                return wc.writeContract({
                  address: registryAddr!,
                  abi: credentialRegistryAbi,
                  functionName: "invalidateBatch",
                  args: [BigInt(invalidateBatchId), invalidateReason.trim()],
                  account: wc.account!,
                  chain: wc.chain,
                });
              })
            }
          >
            Invalidate Batch
          </button>

          <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "16px 0" }} />

          <div className="form-grid">
            <div className="field">
              <label>Batch ID (Suspended Institution)</label>
              <input
                type="number"
                value={fallbackBatchId}
                onChange={(e) => setFallbackBatchId(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Salted Leaf Hash (0x…)</label>
              <input
                placeholder="0x…"
                value={fallbackLeaf}
                onChange={(e) => setFallbackLeaf(e.target.value)}
              />
            </div>
          </div>
          <button
            className="btn btn-secondary"
            disabled={busy || !registryAddr || !fallbackLeaf.startsWith("0x")}
            onClick={() =>
              runTx(`Authority Fallback Revoke in Batch #${fallbackBatchId}`, async () => {
                const wc = await getActiveWalletClient();
                return wc.writeContract({
                  address: registryAddr!,
                  abi: credentialRegistryAbi,
                  functionName: "authorityRevokeCredential",
                  args: [BigInt(fallbackBatchId), fallbackLeaf.trim() as Hex32],
                  account: wc.account!,
                  chain: wc.chain,
                });
              })
            }
          >
            Authority Fallback Revoke
          </button>
        </div>
      </div>

      {/* Tier 0: Consortium Multi-Sig Governance */}
      <div className="card">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              Tier 0 · Consortium Multi-Signature Administrator ({threshold}-of-{signers.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
              Propose as Signer 0, then switch to Signer 1 to approve &amp; execute. Enforces EU
              Data Act Art. 36 emergency pause without disabling public read verification.
            </p>
          </div>
          <div className="btn-row">
            <span className={`badge ${paused ? "badge-amber" : "badge-green"}`}>
              Registry Writes: {paused ? "PAUSED" : "ACTIVE"}
            </span>
            <button
              className="btn btn-danger btn-sm"
              disabled={busy || !multiSigAddr || !registryAddr}
              onClick={() =>
                runTx(`Propose ${paused ? "Unpause" : "Emergency Pause"}`, async () => {
                  const wc = await getActiveWalletClient();
                  const data = encodeFunctionData({
                    abi: credentialRegistryAbi,
                    functionName: "setPaused",
                    args: [!paused],
                  });
                  return wc.writeContract({
                    address: multiSigAddr!,
                    abi: consortiumMultiSigAbi,
                    functionName: "propose",
                    args: [
                      registryAddr!,
                      data,
                      paused
                        ? "Resume registry writes (end emergency pause)"
                        : "Data Act Art. 36 emergency write pause (reads stay live)",
                    ],
                    account: wc.account!,
                    chain: wc.chain,
                  });
                })
              }
            >
              Propose {paused ? "Resume Writes" : "Emergency Write Pause"}
            </button>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: "0.94rem" }}>Registered National Authorities ({authorities.length})</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Authority</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {authorities.map((a) => (
                    <tr key={a.address}>
                      <td>
                        <span className="badge badge-teal">{a.countryCode}</span>
                      </td>
                      <td>
                        <strong>{a.name}</strong>
                        <div className="mono" style={{ fontSize: "0.73rem", color: "var(--muted)" }}>
                          {a.address}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${a.active ? "badge-green" : "badge-amber"}`}>
                          {a.active ? "Active" : "Suspended"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 style={{ fontSize: "0.94rem" }}>Propose New National Accreditation Authority</h3>
            <div className="form-grid">
              <div className="field">
                <label>ISO Country (2 letters)</label>
                <input
                  maxLength={2}
                  value={newAuthCountry}
                  onChange={(e) => setNewAuthCountry(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Authority Name</label>
                <input value={newAuthName} onChange={(e) => setNewAuthName(e.target.value)} />
              </div>
            </div>
            <div className="field" style={{ marginBottom: 10 }}>
              <label>Authority Address (0x…)</label>
              <input value={newAuthAddr} onChange={(e) => setNewAuthAddr(e.target.value)} />
            </div>
            <button
              className="btn btn-primary btn-sm"
              disabled={busy || !multiSigAddr || !registryAddr}
              onClick={() =>
                runTx(`Propose Authority ${newAuthCountry.toUpperCase()}`, async () => {
                  const wc = await getActiveWalletClient();
                  const data = encodeFunctionData({
                    abi: credentialRegistryAbi,
                    functionName: "registerAuthority",
                    args: [
                      newAuthAddr.trim() as Address,
                      toBytes2Country(newAuthCountry),
                      newAuthName.trim(),
                    ],
                  });
                  return wc.writeContract({
                    address: multiSigAddr!,
                    abi: consortiumMultiSigAbi,
                    functionName: "propose",
                    args: [
                      registryAddr!,
                      data,
                      `Register ${newAuthCountry.toUpperCase()} authority: ${newAuthName.trim()}`,
                    ],
                    account: wc.account!,
                    chain: wc.chain,
                  });
                })
              }
            >
              Create Multi-Sig Proposal
            </button>
          </div>
        </div>

        <h3 style={{ fontSize: "0.94rem" }}>Governance Proposals ({proposals.length})</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Description</th>
                <th>Approvals</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {[...proposals].reverse().map((p) => (
                <tr key={p.id}>
                  <td>#{p.id}</td>
                  <td>{p.description}</td>
                  <td>
                    <span className="badge badge-navy">
                      {p.approvalCount} / {threshold}
                    </span>
                  </td>
                  <td>
                    {p.executed ? (
                      <span className="badge badge-green">Executed</span>
                    ) : p.approvalCount >= threshold ? (
                      <span className="badge badge-teal">Ready to Execute</span>
                    ) : (
                      <span className="badge badge-amber">Pending Quorum</span>
                    )}
                  </td>
                  <td>
                    {!p.executed && (
                      <div className="btn-row">
                        <button
                          className="btn btn-secondary btn-sm"
                          disabled={busy || !multiSigAddr}
                          onClick={() =>
                            runTx(`Approve Proposal #${p.id}`, async () => {
                              const wc = await getActiveWalletClient();
                              return wc.writeContract({
                                address: multiSigAddr!,
                                abi: consortiumMultiSigAbi,
                                functionName: "approve",
                                args: [BigInt(p.id)],
                                account: wc.account!,
                                chain: wc.chain,
                              });
                            })
                          }
                        >
                          Approve
                        </button>
                        <button
                          className="btn btn-teal btn-sm"
                          disabled={busy || !multiSigAddr || p.approvalCount < threshold}
                          onClick={() =>
                            runTx(`Execute Proposal #${p.id}`, async () => {
                              const wc = await getActiveWalletClient();
                              return wc.writeContract({
                                address: multiSigAddr!,
                                abi: consortiumMultiSigAbi,
                                functionName: "execute",
                                args: [BigInt(p.id)],
                                account: wc.account!,
                                chain: wc.chain,
                              });
                            })
                          }
                        >
                          Execute
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
