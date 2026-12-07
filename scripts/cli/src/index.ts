import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import {
  ANVIL_DEMO_KEYS,
  anchorBatchOnChain,
  buildBatch,
  createRegistryPublicClient,
  createRegistryWalletClient,
  extractCredentialFromPdf,
  finalizePackages,
  generateSyntheticCohort,
  parseDeploymentManifest,
  renderCredentialPdf,
  revokeCredentialOnChain,
  verifyAnchoredPackage,
  type AnchoredCredentialPackage,
} from "@lu-bc/core";
import { loadBundledFontsNode } from "../../../packages/core/src/pdfNode";

function getArg(args: string[], flag: string, fallback?: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}

function loadManifest(manifestPath: string) {
  const raw = JSON.parse(readFileSync(resolve(manifestPath), "utf8"));
  return parseDeploymentManifest(raw);
}

const INSTITUTIONS = {
  LU: {
    name: "University of Latvia",
    key: ANVIL_DEMO_KEYS.universityOfLatvia,
    idField: "universityOfLatviaId" as const,
  },
  RTU: {
    name: "Riga Technical University",
    key: ANVIL_DEMO_KEYS.rigaTechnicalUniversity,
    idField: "rigaTechnicalUniversityId" as const,
  },
  VU: {
    name: "Vilnius University",
    key: ANVIL_DEMO_KEYS.vilniusUniversity,
    idField: "vilniusUniversityId" as const,
  },
};

async function main() {
  const [, , command, ...args] = process.argv;
  const rpcUrl = getArg(args, "--rpc", process.env.RPC_URL ?? "http://127.0.0.1:8545")!;
  const deploymentPath = getArg(
    args,
    "--deployment",
    process.env.DEPLOYMENT_FILE ?? "deployments/local.json",
  )!;

  if (!command || command === "--help" || command === "-h") {
    console.log(`Usage:
  pnpm cli issue  --institution <LU|RTU|VU> --size <N> [--seed <S>] [--out <dir>] [--pdf]
  pnpm cli verify --file <credential.json|credential.pdf>
  pnpm cli revoke --institution <LU|RTU|VU> --file <credential.json|credential.pdf>
  pnpm cli pdf    --file <credential.json> [--out <diploma.pdf>]`);
    process.exit(0);
  }

  if (command === "pdf") {
    const filePath = getArg(args, "--file");
    if (!filePath) throw new Error("--file is required");
    const pkg = JSON.parse(readFileSync(resolve(filePath), "utf8")) as AnchoredCredentialPackage;
    const fonts = loadBundledFontsNode();
    const pdfBytes = await renderCredentialPdf(pkg, fonts);
    const outPath = getArg(args, "--out", filePath.replace(/\.json$/i, "") + ".pdf")!;
    writeFileSync(resolve(outPath), pdfBytes);
    console.log(`Rendered PDF (${pdfBytes.length} bytes) -> ${outPath}`);
    return;
  }

  const manifest = loadManifest(deploymentPath);
  const publicClient = createRegistryPublicClient(rpcUrl, manifest.chainId);

  if (command === "issue") {
    const code = (getArg(args, "--institution", "LU") ?? "LU").toUpperCase() as keyof typeof INSTITUTIONS;
    const inst = INSTITUTIONS[code];
    if (!inst) throw new Error(`Unknown institution code: ${code}`);

    const size = Number(getArg(args, "--size", "16"));
    const seed = Number(getArg(args, "--seed", "20261019"));
    const outDir = resolve(getArg(args, "--out", `tmp-demo/${code.toLowerCase()}-batch`)!);
    const emitPdf = args.includes("--pdf");

    const institutionId = manifest[inst.idField];
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry,
      institutionId,
      institutionName: inst.name,
      size,
      seed,
    });

    const built = buildBatch(drafts);
    const { walletClient } = createRegistryWalletClient(rpcUrl, inst.key, manifest.chainId);
    const tx = await anchorBatchOnChain({
      publicClient,
      walletClient,
      registry: manifest.credentialRegistry as `0x${string}`,
      merkleRoot: built.rootHex,
      credentialCount: size,
      metadataUri: `cohort:${code}-2026-n${size}`,
    });

    const packages = finalizePackages(built, {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: tx.batchId,
    });

    mkdirSync(outDir, { recursive: true });
    const fonts = emitPdf ? loadBundledFontsNode() : null;

    for (let i = 0; i < packages.length; i++) {
      const pkg = packages[i]!;
      const stem = `credential-${String(i + 1).padStart(4, "0")}`;
      writeFileSync(resolve(outDir, `${stem}.json`), JSON.stringify(pkg, null, 2) + "\n", "utf8");
      if (fonts) {
        const pdfBytes = await renderCredentialPdf(pkg, fonts);
        writeFileSync(resolve(outDir, `${stem}.pdf`), pdfBytes);
      }
    }

    console.log(
      JSON.stringify(
        {
          institution: inst.name,
          batchId: tx.batchId,
          credentialCount: size,
          merkleRoot: built.rootHex,
          gasUsed: tx.gasUsed.toString(),
          txHash: tx.txHash,
          outDir,
          pdfsGenerated: emitPdf,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (command === "verify") {
    const filePath = getArg(args, "--file");
    if (!filePath) throw new Error("--file is required");
    const abs = resolve(filePath);
    let rawPackage: unknown;
    if (abs.toLowerCase().endsWith(".pdf")) {
      const extracted = await extractCredentialFromPdf(new Uint8Array(readFileSync(abs)));
      if (!extracted) {
        console.error(`No embedded credential.json found inside ${basename(abs)}`);
        process.exit(1);
      }
      rawPackage = extracted;
    } else {
      rawPackage = JSON.parse(readFileSync(abs, "utf8"));
    }

    const outcome = await verifyAnchoredPackage(rawPackage, {
      publicClient,
      trust: {
        chainId: manifest.chainId,
        registry: manifest.credentialRegistry as `0x${string}`,
      },
    });
    console.log(JSON.stringify(outcome, null, 2));
    if (!outcome.valid) process.exit(2);
    return;
  }

  if (command === "revoke") {
    const code = (getArg(args, "--institution", "LU") ?? "LU").toUpperCase() as keyof typeof INSTITUTIONS;
    const inst = INSTITUTIONS[code];
    if (!inst) throw new Error(`Unknown institution code: ${code}`);
    const filePath = getArg(args, "--file");
    if (!filePath) throw new Error("--file is required");

    const abs = resolve(filePath);
    const pkg = (
      abs.toLowerCase().endsWith(".pdf")
        ? await extractCredentialFromPdf(new Uint8Array(readFileSync(abs)))
        : JSON.parse(readFileSync(abs, "utf8"))
    ) as AnchoredCredentialPackage;

    const { walletClient } = createRegistryWalletClient(rpcUrl, inst.key, manifest.chainId);
    const tx = await revokeCredentialOnChain({
      publicClient,
      walletClient,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: pkg.proof.batchId,
      saltedLeafHash: pkg.proof.leafHash as `0x${string}`,
    });

    console.log(
      JSON.stringify(
        {
          revoked: true,
          batchId: pkg.proof.batchId,
          leafHash: pkg.proof.leafHash,
          gasUsed: tx.gasUsed.toString(),
          txHash: tx.txHash,
        },
        null,
        2,
      ),
    );
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
