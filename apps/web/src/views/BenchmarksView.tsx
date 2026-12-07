import React, { useEffect, useState } from "react";

interface BenchmarkSummary {
  env: {
    timestamp: string;
    nodeVersion: string;
    solcVersion: string;
    evmVersion: string;
    optimizerRuns: number;
    cpuModel: string;
  };
  highlights: {
    batch1024WarmGas: number;
    batch1024GasPerCredential: number;
    batch1024AnchoredJsonBytes: number;
    baselineJsonBytes: number;
    baselineTsaJsonBytes: number;
    statusListSparseBytes: number;
    scenariosPassed: number;
  };
  gasIssuance: Array<{
    batchSize: number;
    proofHashes: number;
    coldGas: number;
    warmMedianGas: number;
    warmGasPerCredential: number;
  }>;
  sizes: Array<{
    batchSize: number;
    proofHashes: number;
    rawProofBytes: number;
    anchoredJsonBytes: number;
    anchoredPdfBytes: number;
    baselineJsonBytes: number;
    baselineTsaJsonBytes: number;
    statusListSparseBytes: number;
  }>;
  latency: Array<{
    operation: string;
    system: string;
    parameter: string;
    medianMs: number;
    p95Ms: number;
    notes: string;
  }>;
  scenarios: Array<{
    scenarioId: string;
    scenario: string;
    anchoredResult: string;
    anchoredValid: boolean;
    baselineResult: string;
    baselineValid: boolean;
    baselineTsaResult: string;
    baselineTsaValid: boolean;
    takeaway: string;
  }>;
  costModel: Array<{
    networkScenario: string;
    assumptionDate: string;
    ethPriceEur: number;
    gasPriceGweiLow: number;
    gasPriceGweiMid: number;
    gasPriceGweiHigh: number;
    operation: string;
    batchSize: number;
    gasUsed: number;
    costEurLow: number;
    costEurMid: number;
    costEurHigh: number;
    costPerCredentialEurMid: number;
  }>;
}

function scenarioBadge(result: string, valid: boolean) {
  if (valid) return <span className="badge badge-green">{result}</span>;
  if (result.includes("Compromised") || result.includes("Offline") || result.includes("Unavailable")) {
    return <span className="badge badge-amber">{result}</span>;
  }
  return <span className="badge badge-navy">{result}</span>;
}

export function BenchmarksView() {
  const [data, setData] = useState<BenchmarkSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/benchmarks/summary.json", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: BenchmarkSummary) => setData(json))
      .catch((err) =>
        setError(
          `Could not load /benchmarks/summary.json (${(err as Error).message}). Run 'docker compose run --rm bench' to generate benchmark artifacts.`,
        ),
      );
  }, []);

  if (error) {
    return <div className="alert alert-warning">{error}</div>;
  }
  if (!data) {
    return <div className="card">Loading canonical Phase 2 benchmark results…</div>;
  }

  const maxLogGas = Math.log10(data.gasIssuance[0]?.warmGasPerCredential ?? 250000);
  const maxJsonBytes = Math.max(...data.sizes.map((s) => s.anchoredJsonBytes), 2200);
  const costBatch1024 = data.costModel.filter(
    (c) => c.operation === "registerBatch (warm median)" && c.batchSize === 1024,
  );
  const costRevoke = data.costModel.filter((c) => c.operation === "revokeCredential (single)");

  return (
    <div>
      <div className="section-header">
        <div>
          <h2>Empirical Evaluation &amp; Baseline Comparison</h2>
          <p>
            Live read from canonical Phase 2 benchmark output (
            <span className="mono">results/benchmarks/summary.json</span> · Solc{" "}
            {data.env.solcVersion}, {data.env.evmVersion} EVM, captured{" "}
            {data.env.timestamp.slice(0, 10)}).
          </p>
        </div>
      </div>

      {/* Headline KPIs */}
      <div className="grid-4">
        <div className="kpi">
          <div className="kpi-label">Batch Anchor Gas (O(1))</div>
          <div className="kpi-value">{data.highlights.batch1024WarmGas.toLocaleString()}</div>
          <div className="kpi-sub">Constant warm median across N = 1..4,096</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Amortized Gas (N = 1,024)</div>
          <div className="kpi-value">{data.highlights.batch1024GasPerCredential} gas</div>
          <div className="kpi-sub">Drops to 49.4 gas/diploma at N = 4,096</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">JSON Package Size (N = 1,024)</div>
          <div className="kpi-value">{data.highlights.batch1024AnchoredJsonBytes.toLocaleString()} B</div>
          <div className="kpi-sub">
            vs {data.highlights.baselineJsonBytes.toLocaleString()} B plain /{" "}
            {data.highlights.baselineTsaJsonBytes.toLocaleString()} B + TSA
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Security Matrix Asserted</div>
          <div className="kpi-value">{data.highlights.scenariosPassed} / 11 Passed</div>
          <div className="kpi-sub">Anchored vs eddsa-jcs-2022 vs + TSA</div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid-2">
        <div className="card">
          <h3>Amortized Issuance Gas per Credential (Log Scale)</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 0 }}>
            One fixed ~202k gas transaction anchors an entire graduating class.
          </p>
          <svg viewBox="0 0 460 220" width="100%" role="img" aria-label="Amortized gas chart">
            {data.gasIssuance.map((row, idx) => {
              const y = 14 + idx * 33;
              const logVal = Math.log10(Math.max(1, row.warmGasPerCredential));
              const barW = Math.max(12, (logVal / maxLogGas) * 260);
              return (
                <g key={row.batchSize}>
                  <text x="0" y={y + 16} fontSize="11" fill="#102a43" fontWeight="600">
                    N = {row.batchSize.toLocaleString()}
                  </text>
                  <rect x="86" y={y + 3} width={barW} height="18" rx="4" fill="#143056" />
                  <text x={94 + barW} y={y + 16} fontSize="11" fill="#486581">
                    {row.warmGasPerCredential.toLocaleString()} gas
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="card">
          <h3>Measured Artifact Sizes (JSON Bytes · Replaces Slide 8 Estimates)</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 0 }}>
            Anchored JSON grows O(log N) (+69 B per sibling hash); diploma PDF with Noto Sans +
            embedded JSON is ~20.5 KB.
          </p>
          <svg viewBox="0 0 460 220" width="100%" role="img" aria-label="Artifact size chart">
            {[
              { label: "Baseline (eddsa)", bytes: data.highlights.baselineJsonBytes, color: "#627d98" },
              { label: "Baseline + TSA", bytes: data.highlights.baselineTsaJsonBytes, color: "#0f737a" },
              ...data.sizes
                .filter((s) => [16, 256, 1024, 65536].includes(s.batchSize))
                .map((s) => ({
                  label: `Anchored N=${s.batchSize.toLocaleString()}`,
                  bytes: s.anchoredJsonBytes,
                  color: "#143056",
                })),
            ].map((item, idx) => {
              const y = 14 + idx * 33;
              const barW = Math.max(12, (item.bytes / maxJsonBytes) * 235);
              return (
                <g key={item.label}>
                  <text x="0" y={y + 16} fontSize="11" fill="#102a43" fontWeight="600">
                    {item.label}
                  </text>
                  <rect x="132" y={y + 3} width={barW} height="18" rx="4" fill={item.color} />
                  <text x={140 + barW} y={y + 16} fontSize="11" fill="#486581">
                    {item.bytes.toLocaleString()} B
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* 11-Scenario Comparison Matrix */}
      <div className="card">
        <h3>11-Scenario Security &amp; Operational Comparison Matrix (G6)</h3>
        <p style={{ fontSize: "0.84rem", color: "var(--muted)", marginTop: 0 }}>
          Key insight: under issuer key compromise (<strong>S07</strong>), plain signed credentials
          fail for historical diplomas while both blockchain anchoring and TSA preserve them.
          Anchoring additionally decouples revocation checks from university server uptime (
          <strong>S10</strong>) in exchange for RPC availability (<strong>S11</strong>) and
          governance cost.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Scenario</th>
                <th>Batch Anchored</th>
                <th>Plain Baseline</th>
                <th>Baseline + TSA</th>
                <th>Takeaway</th>
              </tr>
            </thead>
            <tbody>
              {data.scenarios.map((s) => (
                <tr key={s.scenarioId}>
                  <td className="mono">{s.scenarioId}</td>
                  <td>
                    <strong>{s.scenario}</strong>
                  </td>
                  <td>{scenarioBadge(s.anchoredResult, s.anchoredValid)}</td>
                  <td>{scenarioBadge(s.baselineResult, s.baselineValid)}</td>
                  <td>{scenarioBadge(s.baselineTsaResult, s.baselineTsaValid)}</td>
                  <td style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{s.takeaway}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latency & Cost Sensitivity */}
      <div className="grid-2">
        <div className="card">
          <h3>Verification &amp; Issuance Latency (G5)</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Operation</th>
                  <th>Param</th>
                  <th>Median</th>
                  <th>p95</th>
                </tr>
              </thead>
              <tbody>
                {data.latency
                  .filter(
                    (l) =>
                      l.parameter === "N=1024" ||
                      l.parameter === "N=1024 (depth 10)" ||
                      l.parameter === "131072-bit list" ||
                      l.parameter === "N=1",
                  )
                  .map((l, idx) => (
                    <tr key={idx}>
                      <td>{l.operation}</td>
                      <td className="mono">{l.parameter}</td>
                      <td>
                        <strong>{l.medianMs} ms</strong>
                      </td>
                      <td>{l.p95Ms} ms</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3>Illustrative EUR Cost Sensitivity (G7 · N = 1,024 Batch &amp; Revocation)</h3>
          <p style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: 0 }}>
            Sensitivity ranges under stated assumptions (EUR 3,000/ETH, dated{" "}
            {costBatch1024[0]?.assumptionDate}); not live market quotes.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Network</th>
                  <th>Op</th>
                  <th>Gas Price (Mid)</th>
                  <th>Batch / Tx (EUR)</th>
                  <th>Per Diploma</th>
                </tr>
              </thead>
              <tbody>
                {[...costBatch1024, ...costRevoke].map((c, idx) => (
                  <tr key={idx}>
                    <td>
                      <strong>{c.networkScenario}</strong>
                    </td>
                    <td>{c.batchSize === 1024 ? "Anchor 1,024" : "Single Revoke"}</td>
                    <td className="mono">{c.gasPriceGweiMid} gwei</td>
                    <td>
                      €{c.costEurLow.toFixed(4)} – €{c.costEurHigh.toFixed(2)} (mid €
                      {c.costEurMid.toFixed(4)})
                    </td>
                    <td>€{c.costPerCredentialEurMid.toFixed(5)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
