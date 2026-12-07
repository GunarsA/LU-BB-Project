import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { resolve } from "node:path";
import { createTestClient, http } from "viem";
import { foundry } from "viem/chains";
import { createRegistryPublicClient, parseDeploymentManifest } from "@lu-bc/core";
import { buildCostModel } from "./costModel";
import { writeCsv } from "./csv";
import { runGasBenchmarks } from "./gas";
import { runLatencyBenchmarks } from "./latency";
import { runScenarioMatrix } from "./scenarios";
import { runSizeBenchmarks } from "./sizes";

function tryGitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString("utf8")
      .trim();
  } catch {
    return "uncommitted";
  }
}

async function main() {
  const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545";
  const deploymentFile = resolve(process.env.DEPLOYMENT_FILE ?? "deployments/local.json");
  const resultsDir = resolve(process.env.RESULTS_DIR ?? "results/benchmarks");

  console.log(`Benchmark runner starting`);
  console.log(`  RPC_URL:         ${rpcUrl}`);
  console.log(`  DEPLOYMENT_FILE: ${deploymentFile}`);
  console.log(`  RESULTS_DIR:     ${resultsDir}`);

  const manifest = parseDeploymentManifest(JSON.parse(readFileSync(deploymentFile, "utf8")));
  const publicClient = createRegistryPublicClient(rpcUrl, manifest.chainId);
  const testClient = createTestClient({
    chain: foundry,
    mode: "anvil",
    transport: http(rpcUrl),
  });

  mkdirSync(resultsDir, { recursive: true });

  console.log("[1/5] Running G1-G3 gas benchmarks...");
  const { issuance, operations, verifyDepth } = await runGasBenchmarks({
    rpcUrl,
    manifest,
    publicClient,
    testClient,
  });

  console.log("[2/5] Running G4 artifact & proof size benchmarks...");
  const sizes = await runSizeBenchmarks(manifest);

  console.log("[3/5] Running G5 latency benchmarks...");
  const latency = await runLatencyBenchmarks({
    rpcUrl,
    manifest,
    publicClient,
    testClient,
  });

  console.log("[4/5] Running G6 security & operational scenario matrix (with assertions)...");
  const scenarios = await runScenarioMatrix({
    rpcUrl,
    manifest,
    publicClient,
    testClient,
  });

  console.log("[5/5] Building G7 sensitivity cost model...");
  const runDate = new Date().toISOString();
  const costModel = buildCostModel({
    issuance,
    operations,
    assumptionDate: runDate.slice(0, 10),
  });

  // Write all CSVs
  writeCsv(
    resolve(resultsDir, "gas_issuance.csv"),
    [
      "batchSize",
      "proofHashes",
      "coldGas",
      "warmMedianGas",
      "warmMinGas",
      "warmMaxGas",
      "coldGasPerCredential",
      "warmGasPerCredential",
      "repeats",
    ],
    issuance,
  );

  writeCsv(
    resolve(resultsDir, "gas_operations.csv"),
    ["operation", "actor", "count", "gasUsed", "gasPerItem", "notes"],
    operations,
  );

  writeCsv(
    resolve(resultsDir, "gas_verify_depth.csv"),
    ["batchSize", "proofDepth", "estimatedGasEthCall", "txFeeWei"],
    verifyDepth,
  );

  writeCsv(
    resolve(resultsDir, "sizes.csv"),
    [
      "batchSize",
      "proofHashes",
      "rawProofBytes",
      "anchoredJsonBytes",
      "anchoredPdfBytes",
      "baselineJsonBytes",
      "baselineTsaJsonBytes",
      "statusListSparseBytes",
      "statusList5PctRevokedBytes",
    ],
    sizes,
  );

  writeCsv(
    resolve(resultsDir, "latency.csv"),
    ["operation", "system", "parameter", "medianMs", "p95Ms", "meanMs", "samples", "notes"],
    latency,
  );

  writeCsv(
    resolve(resultsDir, "scenarios.csv"),
    [
      "scenarioId",
      "scenario",
      "anchoredResult",
      "anchoredValid",
      "baselineResult",
      "baselineValid",
      "baselineTsaResult",
      "baselineTsaValid",
      "takeaway",
    ],
    scenarios,
  );

  writeCsv(
    resolve(resultsDir, "cost_model.csv"),
    [
      "networkScenario",
      "assumptionDate",
      "ethPriceEur",
      "gasPriceGweiLow",
      "gasPriceGweiMid",
      "gasPriceGweiHigh",
      "operation",
      "batchSize",
      "gasUsed",
      "costEurLow",
      "costEurMid",
      "costEurHigh",
      "costPerCredentialEurMid",
      "notes",
    ],
    costModel,
  );

  const envMetadata = {
    timestamp: runDate,
    gitCommit: tryGitCommit(),
    nodeVersion: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    cpuModel: os.cpus()[0]?.model ?? "unknown",
    cpuCores: os.cpus().length,
    solcVersion: "0.8.24",
    evmVersion: "cancun",
    optimizerRuns: 200,
    chainId: manifest.chainId,
    credentialRegistry: manifest.credentialRegistry,
    consortiumMultiSig: manifest.consortiumMultiSig,
  };

  writeFileSync(resolve(resultsDir, "env.json"), JSON.stringify(envMetadata, null, 2) + "\n", "utf8");

  const summary = {
    env: envMetadata,
    highlights: {
      batch1024WarmGas: issuance.find((r) => r.batchSize === 1024)?.warmMedianGas ?? null,
      batch1024GasPerCredential:
        issuance.find((r) => r.batchSize === 1024)?.warmGasPerCredential ?? null,
      batch1024AnchoredJsonBytes: sizes.find((r) => r.batchSize === 1024)?.anchoredJsonBytes ?? null,
      baselineJsonBytes: sizes[0]?.baselineJsonBytes ?? null,
      baselineTsaJsonBytes: sizes[0]?.baselineTsaJsonBytes ?? null,
      statusListSparseBytes: sizes[0]?.statusListSparseBytes ?? null,
      scenariosPassed: scenarios.length,
    },
    gasIssuance: issuance,
    gasOperations: operations,
    gasVerifyDepth: verifyDepth,
    sizes,
    latency,
    scenarios,
    costModel,
  };

  writeFileSync(resolve(resultsDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

  console.log(`\nBenchmark suite completed successfully! Wrote 9 artifacts to ${resultsDir}`);
}

main().catch((err) => {
  console.error("Benchmark run failed:", err);
  process.exit(1);
});
