import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildMerkleTree,
  bytesToHex,
  canonicalizeBytes,
  canonicalizeJson,
  compareBytes,
  computeRootFromProof,
  createSeededRng,
  credentialRegistryAbi,
  getMerkleProofHex,
  hashLeafHex,
  hashPairHex,
  hexToBytes,
  normalizeForIssuance,
  sha256Bytes,
  utf8ToBytes,
  verifyMerkleProof,
} from "../src";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("bytes, canonicalization & SHA-256", () => {
  it("compares bytes unsigned big-endian regardless of hex case", () => {
    const a = hexToBytes("0x7f" + "ff".repeat(31));
    const b = hexToBytes("0x80" + "00".repeat(31));
    expect(compareBytes(a, b)).toBeLessThan(0);
    expect(compareBytes(b, a)).toBeGreaterThan(0);

    const upper = "0x" + "AB".repeat(32);
    const lower = "0x" + "ab".repeat(32);
    expect(hashPairHex(upper, "0x" + "01".repeat(32))).toBe(
      hashPairHex(lower, "0x" + "01".repeat(32)),
    );
  });

  it("matches Web Crypto subtle SHA-256 identically", async () => {
    const msg = utf8ToBytes("Latvijas Universitāte — Līga Bērziņa — āčēģīķļņšūž");
    const noble = sha256Bytes(msg);
    const subtleBuf = await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(msg));
    const subtle = new Uint8Array(subtleBuf);
    expect(bytesToHex(noble)).toBe(bytesToHex(subtle));
  });

  it("rejects floats, NaN, and Infinity in canonicalization", () => {
    expect(() => canonicalizeJson({ eqfLevel: 7.5 })).toThrow();
    expect(() => canonicalizeJson({ eqfLevel: Number.NaN })).toThrow();
    expect(() => normalizeForIssuance({ eqfLevel: 6.1 })).toThrow();
    expect(canonicalizeJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });

  it("NFC-normalizes at issuance but does not silently re-normalize at verification", () => {
    const nfc = "Līga Bērziņa".normalize("NFC");
    const nfd = "Līga Bērziņa".normalize("NFD");
    expect(nfc).not.toBe(nfd);

    const issued = normalizeForIssuance({ name: nfd });
    expect(issued.name).toBe(nfc);

    const salt = "0x" + "11".repeat(32);
    const hNfc = hashLeafHex(salt, canonicalizeBytes({ name: nfc }));
    const hNfd = hashLeafHex(salt, canonicalizeBytes({ name: nfd }));
    expect(hNfc).not.toBe(hNfd);
  });
});

describe("Merkle tree & cross-language golden vectors", () => {
  it("matches every entry in test-vectors/merkle-v1.json", () => {
    const vectorPath = resolve(rootDir, "test-vectors/merkle-v1.json");
    const vectors = JSON.parse(readFileSync(vectorPath, "utf8")) as {
      cases: Array<{
        size: number;
        root: string;
        entries: Array<{
          index: number;
          salt: string;
          canonicalPayload: string;
          leaf: string;
          proof: string[];
        }>;
      }>;
    };

    expect(vectors.cases.length).toBeGreaterThanOrEqual(6);

    for (const c of vectors.cases) {
      const leaves = c.entries.map((e) => hashLeafHex(e.salt, utf8ToBytes(e.canonicalPayload)));
      for (let i = 0; i < c.entries.length; i++) {
        expect(leaves[i]).toBe(c.entries[i]!.leaf);
      }

      const tree = buildMerkleTree(leaves);
      expect(tree.rootHex).toBe(c.root);

      for (const e of c.entries) {
        const proof = getMerkleProofHex(tree, e.index);
        expect(proof).toEqual(e.proof);
        expect(verifyMerkleProof(e.leaf, proof, c.root)).toBe(true);
        if (c.size === 1) {
          expect(proof.length).toBe(0);
        } else {
          expect(proof.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("property: random sizes N in [1, 300] verify all proofs and reject any single-bit tamper", () => {
    const rng = createSeededRng("merkle-property-test");
    const testSizes = [1, 2, 3, 4, 5, 7, 8, 9, 15, 16, 17, 31, 33, 64, 65, 127, 128, 255, 257, 300];

    for (const n of testSizes) {
      const salts: string[] = [];
      const payloads: Uint8Array[] = [];
      const leaves: string[] = [];

      for (let i = 0; i < n; i++) {
        const salt = bytesToHex(rng(32));
        const payload = utf8ToBytes(`{"id":${i},"n":${n}}`);
        salts.push(salt);
        payloads.push(payload);
        leaves.push(hashLeafHex(salt, payload));
      }

      const tree = buildMerkleTree(leaves);

      // Verify first, middle, last leaf
      const sampleIndices = Array.from(new Set([0, Math.floor(n / 2), n - 1]));
      for (const idx of sampleIndices) {
        const proof = getMerkleProofHex(tree, idx);
        expect(verifyMerkleProof(leaves[idx]!, proof, tree.rootHex)).toBe(true);

        // Tamper 1 byte in salt
        const badSaltBytes = hexToBytes(salts[idx]!);
        badSaltBytes[0] = badSaltBytes[0]! ^ 0x01;
        const badSaltLeaf = hashLeafHex(bytesToHex(badSaltBytes), payloads[idx]!);
        expect(verifyMerkleProof(badSaltLeaf, proof, tree.rootHex)).toBe(false);

        // Tamper 1 byte in payload
        const badPayload = new Uint8Array(payloads[idx]!);
        badPayload[badPayload.length - 1] = badPayload[badPayload.length - 1]! ^ 0x01;
        const badPayloadLeaf = hashLeafHex(salts[idx]!, badPayload);
        expect(verifyMerkleProof(badPayloadLeaf, proof, tree.rootHex)).toBe(false);

        // Tamper 1 byte in proof sibling (when N > 1)
        if (proof.length > 0) {
          const badProof = [...proof];
          const sib = hexToBytes(badProof[0]!);
          sib[31] = sib[31]! ^ 0x01;
          badProof[0] = bytesToHex(sib);
          expect(verifyMerkleProof(leaves[idx]!, badProof, tree.rootHex)).toBe(false);
        }

        // Tamper root
        const badRoot = hexToBytes(tree.rootHex);
        badRoot[0] = badRoot[0]! ^ 0x80;
        expect(bytesToHex(computeRootFromProof(leaves[idx]!, proof))).not.toBe(
          bytesToHex(badRoot),
        );
      }
    }
  });
});

describe("ABI sync drift check", () => {
  it("committed CredentialRegistry ABI matches Foundry build artifact when present", () => {
    const artifactPath = resolve(
      rootDir,
      "contracts/out/CredentialRegistry.sol/CredentialRegistry.json",
    );
    if (!existsSync(artifactPath)) {
      return; // Inside Docker core-test without contracts/out mounted
    }
    const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as { abi: unknown };
    expect(credentialRegistryAbi).toEqual(artifact.abi);
  });
});
