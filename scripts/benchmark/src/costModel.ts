import { round } from "./csv";
import type { GasIssuanceRow, GasOperationRow } from "./gas";

export interface CostModelRow {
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
  notes: string;
}

/**
 * G7: Illustrative EUR cost ranges under explicitly dated assumptions.
 * Always presented in the paper as sensitivity ranges — never as measured network facts.
 */
export function buildCostModel(params: {
  issuance: readonly GasIssuanceRow[];
  operations: readonly GasOperationRow[];
  assumptionDate: string;
}): CostModelRow[] {
  const { issuance, operations, assumptionDate } = params;

  // Reference ETH/EUR price assumption (illustrative sensitivity anchor; documented in paper)
  const ethPriceEur = 3000;

  const scenarios = [
    {
      name: "Ethereum L1 Mainnet",
      lowGwei: 1.0,
      midGwei: 10.0,
      highGwei: 40.0,
      notes: "Public L1 gas volatility (1–40 gwei sensitivity range at EUR 3,000/ETH)",
    },
    {
      name: "EVM L2 Rollup (e.g. Base / Arbitrum)",
      lowGwei: 0.005,
      midGwei: 0.05,
      highGwei: 0.25,
      notes: "Effective L2 execution + L1 blob posting equivalent range (post-EIP-4844)",
    },
    {
      name: "Permissioned Consortium EVM (e.g. EBSI / Besu)",
      lowGwei: 0,
      midGwei: 0,
      highGwei: 0,
      notes: "Zero per-tx fee; cost shifts to shared validator hosting & governance OpEx",
    },
  ] as const;

  const gasToEur = (gas: number, gwei: number): number => {
    const eth = gas * gwei * 1e-9;
    return eth * ethPriceEur;
  };

  const rows: CostModelRow[] = [];

  for (const s of scenarios) {
    for (const row of issuance) {
      const low = gasToEur(row.warmMedianGas, s.lowGwei);
      const mid = gasToEur(row.warmMedianGas, s.midGwei);
      const high = gasToEur(row.warmMedianGas, s.highGwei);
      rows.push({
        networkScenario: s.name,
        assumptionDate,
        ethPriceEur,
        gasPriceGweiLow: s.lowGwei,
        gasPriceGweiMid: s.midGwei,
        gasPriceGweiHigh: s.highGwei,
        operation: "registerBatch (warm median)",
        batchSize: row.batchSize,
        gasUsed: row.warmMedianGas,
        costEurLow: round(low, 6),
        costEurMid: round(mid, 6),
        costEurHigh: round(high, 6),
        costPerCredentialEurMid: round(mid / row.batchSize, 6),
        notes: s.notes,
      });
    }

    const singleRevoke = operations.find((o) => o.operation === "revokeCredential (single)");
    if (singleRevoke) {
      const low = gasToEur(singleRevoke.gasUsed, s.lowGwei);
      const mid = gasToEur(singleRevoke.gasUsed, s.midGwei);
      const high = gasToEur(singleRevoke.gasUsed, s.highGwei);
      rows.push({
        networkScenario: s.name,
        assumptionDate,
        ethPriceEur,
        gasPriceGweiLow: s.lowGwei,
        gasPriceGweiMid: s.midGwei,
        gasPriceGweiHigh: s.highGwei,
        operation: singleRevoke.operation,
        batchSize: 1,
        gasUsed: singleRevoke.gasUsed,
        costEurLow: round(low, 6),
        costEurMid: round(mid, 6),
        costEurHigh: round(high, 6),
        costPerCredentialEurMid: round(mid, 6),
        notes: s.notes,
      });
    }
  }

  return rows;
}
