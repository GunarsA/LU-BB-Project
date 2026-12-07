import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bytesToHex, utf8ToBytes } from "../bytes";
import { canonicalizeBytes } from "../canonical";
import { hashLeafHex, sha256Bytes } from "../hash";
import { buildMerkleTree, getMerkleProofHex } from "../merkle";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const outPath = resolve(rootDir, "test-vectors/merkle-v1.json");

const SIZES = [1, 2, 3, 5, 16, 17] as const;

interface VectorCase {
  size: number;
  root: string;
  entries: Array<{
    index: number;
    salt: string;
    canonicalPayload: string;
    leaf: string;
    proof: string[];
  }>;
}

const cases: VectorCase[] = [];

for (const size of SIZES) {
  const rawEntries: Array<{ salt: string; canonicalPayload: string; leaf: string }> = [];
  for (let i = 0; i < size; i++) {
    const salt = bytesToHex(sha256Bytes(utf8ToBytes(`golden-salt-v1:${size}:${i}`)));
    const payloadObj = {
      "@context": ["https://www.w3.org/ns/credentials/v2"],
      credentialSubject: {
        achievement: {
          award: "Master of Science in Computer Science",
          eqfLevel: 7,
          programme: "Computer Science",
        },
        name: i % 2 === 0 ? `Līga Bērziņa #${i}` : `Jānis Kalniņš #${i}`,
      },
      id: `urn:uuid:00000000-0000-4000-8000-${String(size * 1000 + i).padStart(12, "0")}`,
      issuer: {
        id: "urn:lu-bc:eip155:31337:0xe7f1725e7734ce288f8367e1bb143e90bb3f0512:institution:1",
        name: "University of Latvia",
      },
      type: ["VerifiableCredential", "AcademicDiplomaCredential"],
      validFrom: "2026-06-20T00:00:00Z",
    };
    const canonicalBytes = canonicalizeBytes(payloadObj);
    const canonicalPayload = new TextDecoder().decode(canonicalBytes);
    const leaf = hashLeafHex(salt, canonicalBytes);
    rawEntries.push({ salt, canonicalPayload, leaf });
  }

  const tree = buildMerkleTree(rawEntries.map((e) => e.leaf));
  const entries = rawEntries.map((e, index) => ({
    index,
    salt: e.salt,
    canonicalPayload: e.canonicalPayload,
    leaf: e.leaf,
    proof: getMerkleProofHex(tree, index),
  }));

  cases.push({
    size,
    root: tree.rootHex,
    entries,
  });
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify(
    {
      version: 1,
      hashAlgorithm: "sha-256",
      canonicalization: "RFC8785",
      leafDomain: "0x00",
      nodeDomain: "0x01",
      cases,
    },
    null,
    2,
  ) + "\n",
  "utf8",
);

console.log(`Generated golden vectors at ${outPath} (${cases.length} batch sizes)`);
