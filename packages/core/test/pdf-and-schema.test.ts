import { describe, expect, it } from "vitest";
import {
  anchoredCredentialPackageSchema,
  buildBatch,
  createSeededRng,
  extractCredentialFromPdf,
  finalizePackages,
  generateSyntheticCohort,
  renderCredentialPdf,
} from "../src";
import { loadBundledFontsNode } from "../src/pdfNode";

const TEST_REGISTRY = "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512" as const;

describe("schema & PDF rendering with Latvian diacritics + embedded JSON", () => {
  it("rejects personal identity codes or unknown fields in credentialSubject", () => {
    const drafts = generateSyntheticCohort({
      chainId: 31337,
      registry: TEST_REGISTRY,
      institutionId: 1,
      institutionName: "University of Latvia",
      size: 2,
      seed: 42,
    });
    const built = buildBatch(drafts, { rng: createSeededRng("schema-test") });
    const [pkg] = finalizePackages(built, {
      chainId: 31337,
      registry: TEST_REGISTRY,
      batchId: 1,
    });

    const withPersonalCode = {
      ...pkg!,
      credentialSubject: {
        ...pkg!.credentialSubject,
        personalCode: "010199-12345",
      },
    };

    const parsed = anchoredCredentialPackageSchema.safeParse(withPersonalCode);
    expect(parsed.success).toBe(false);
  });

  it("renders diploma PDF with Latvian diacritics and round-trips embedded credential.json", async () => {
    const drafts = generateSyntheticCohort({
      chainId: 31337,
      registry: TEST_REGISTRY,
      institutionId: 1,
      institutionName: "Latvijas Universitāte",
      size: 4,
      seed: 99,
    });

    // Explicitly include every Latvian diacritic in the first graduate's name
    drafts[0] = {
      ...drafts[0]!,
      credentialSubject: {
        ...drafts[0]!.credentialSubject,
        name: "Jānis Čakste-Ērglis Ģīķļņšūž",
      },
    };

    const built = buildBatch(drafts, { rng: createSeededRng("pdf-test") });
    const packages = finalizePackages(built, {
      chainId: 31337,
      registry: TEST_REGISTRY,
      batchId: 7,
    });

    const fonts = loadBundledFontsNode();
    const pdfBytes = await renderCredentialPdf(packages[0]!, fonts);

    // Valid PDF header
    const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
    expect(header).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(5_000);

    // Round-trip embedded JSON extraction
    const extracted = await extractCredentialFromPdf(pdfBytes);
    expect(extracted).toEqual(packages[0]);
  });
});
