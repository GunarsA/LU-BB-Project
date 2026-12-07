import { describe, expect, it } from "vitest";
import {
  BitstringStatusListService,
  createSeededRng,
  decodeBitstring,
  decodeEd25519PublicKeyMultibase,
  encodeBitstring,
  generateEd25519KeyPair,
  generateSyntheticCohort,
  isBitSet,
  issueSealedCredential,
  MIN_BITSTRING_ENTRIES,
  setBit,
  signEddsaJcs2022,
  TrustedIssuerList,
  TrustedTimestampAuthority,
  verifyEddsaJcs2022,
  verifySealedCredential,
} from "../src";

const TEST_REGISTRY = "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512" as const;

describe("W3C eddsa-jcs-2022 & Bitstring Status List v1.0", () => {
  it("encodes/decodes Ed25519 multikey and signs/verifies W3C eddsa-jcs-2022 documents", () => {
    const rng = createSeededRng("ed25519-test-key");
    const kp = generateEd25519KeyPair("did:example:lu", rng(32));

    expect(kp.publicKeyMultibase.startsWith("z6Mk")).toBe(true);
    expect(decodeEd25519PublicKeyMultibase(kp.publicKeyMultibase)).toEqual(kp.publicKey);

    const doc = {
      "@context": ["https://www.w3.org/ns/credentials/v2"],
      id: "urn:uuid:test-1",
      credentialSubject: { name: "Līga Bērziņa", award: "MSc" },
    };

    const signed = signEddsaJcs2022(doc, {
      privateKey: kp.privateKey,
      verificationMethod: kp.verificationMethod,
      created: "2026-06-20T00:00:00Z",
    });

    expect(signed.proof.cryptosuite).toBe("eddsa-jcs-2022");
    expect(signed.proof.proofValue.startsWith("z")).toBe(true);
    expect(verifyEddsaJcs2022(signed, kp.publicKey)).toBe(true);

    // Tampering fails verification
    const tampered = {
      ...signed,
      credentialSubject: { ...signed.credentialSubject, award: "PhD" },
    };
    expect(verifyEddsaJcs2022(tampered, kp.publicKey)).toBe(false);
  });

  it("encodes and decodes MSB-first W3C Bitstring Status List with >= 131,072 entries", () => {
    const raw = new Uint8Array(MIN_BITSTRING_ENTRIES / 8);
    expect(isBitSet(raw, 0)).toBe(false);
    expect(isBitSet(raw, 42)).toBe(false);

    setBit(raw, 0, true);
    setBit(raw, 42, true);
    setBit(raw, 131_071, true);

    // MSB-first check: index 0 is bit 7 (0x80) of byte 0
    expect(raw[0]).toBe(0x80);

    const encoded = encodeBitstring(raw);
    expect(encoded.startsWith("u")).toBe(true);
    // Highly compressed sparse bitstring
    expect(encoded.length).toBeLessThan(200);

    const decoded = decodeBitstring(encoded);
    expect(decoded.length).toBe(raw.length);
    expect(isBitSet(decoded, 0)).toBe(true);
    expect(isBitSet(decoded, 1)).toBe(false);
    expect(isBitSet(decoded, 42)).toBe(true);
    expect(isBitSet(decoded, 131_071)).toBe(true);
  });
});

describe("Sealed-Credential Baseline vs Baseline + TSA scenarios", () => {
  const setup = () => {
    const rng = createSeededRng("baseline-scenario");
    const drafts = generateSyntheticCohort({
      chainId: 31337,
      registry: TEST_REGISTRY,
      institutionId: 1,
      institutionName: "University of Latvia",
      size: 4,
      seed: 123,
    });
    const issuerId = drafts[0]!.issuer.id;
    const luKp = generateEd25519KeyPair(issuerId, rng(32));
    const rtuIssuerId = drafts[0]!.issuer.id.replace(":institution:1", ":institution:2");
    const rtuKp = generateEd25519KeyPair(rtuIssuerId, rng(32));

    const trustedList = new TrustedIssuerList();
    trustedList.register({
      issuerId,
      issuerName: "University of Latvia",
      countryCode: "LV",
      verificationMethod: luKp.verificationMethod,
      publicKey: luKp.publicKey,
      validFromMs: Date.parse("2025-01-01T00:00:00Z"),
      validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
    });
    trustedList.register({
      issuerId: rtuIssuerId,
      issuerName: "Riga Technical University",
      countryCode: "LV",
      verificationMethod: rtuKp.verificationMethod,
      publicKey: rtuKp.publicKey,
      validFromMs: Date.parse("2025-01-01T00:00:00Z"),
      validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
    });

    const statusService = new BitstringStatusListService({
      listUrl: "https://status.lu.lv/credentials/2026",
      issuerId,
      keyPair: luKp,
    });
    const statusServices = new Map([[statusService.listUrl, statusService]]);
    const tsa = new TrustedTimestampAuthority("urn:tsa:eu-demo-1", rng(32));

    return { drafts, luKp, rtuKp, trustedList, statusService, statusServices, tsa };
  };

  it("handles valid, altered, revoked, issuer impersonation, and offline status server", () => {
    const { drafts, luKp, rtuKp, trustedList, statusService, statusServices } = setup();
    const nowMs = Date.parse("2026-07-01T00:00:00Z");

    const sealed = issueSealedCredential({
      payload: drafts[0]!,
      keyPair: luKp,
      statusService,
      statusIndex: 10,
    });

    expect(
      verifySealedCredential(sealed, { trustedList, statusServices, nowMs }).code,
    ).toBe("Verified");

    // Altered award
    const altered = {
      ...sealed,
      credentialSubject: {
        ...sealed.credentialSubject,
        achievement: { ...sealed.credentialSubject.achievement, award: "Fake Doctorate" },
      },
    };
    expect(
      verifySealedCredential(altered, { trustedList, statusServices, nowMs }).code,
    ).toBe("InvalidSignature");

    // Issuer impersonation (RTU signs a credential claiming LU's issuer.id)
    const impersonated = issueSealedCredential({
      payload: drafts[1]!, // claims LU
      keyPair: rtuKp,
      statusService,
      statusIndex: 11,
    });
    expect(
      verifySealedCredential(impersonated, { trustedList, statusServices, nowMs }).code,
    ).toBe("IssuerMismatch");

    // Revocation via Bitstring Status List
    statusService.revoke(10);
    expect(
      verifySealedCredential(sealed, { trustedList, statusServices, nowMs }).code,
    ).toBe("Revoked");

    // Status server offline
    statusService.online = false;
    expect(
      verifySealedCredential(sealed, { trustedList, statusServices, nowMs }).code,
    ).toBe("StatusServerOffline");
  });

  it("key compromise: plain baseline rejects old diplomas, while TSA preserves pre-compromise diplomas and blocks backdated forgeries", () => {
    const { drafts, luKp, trustedList, statusService, statusServices, tsa } = setup();
    const issueTimeIso = "2026-06-20T10:00:00Z";
    const compromiseTimeMs = Date.parse("2026-08-01T00:00:00Z");
    const postCompromiseTimeIso = "2026-08-05T12:00:00Z";
    const checkNowMs = Date.parse("2026-09-01T00:00:00Z");

    // 1. Plain sealed credential issued BEFORE compromise
    const plainOld = issueSealedCredential({
      payload: drafts[0]!,
      keyPair: luKp,
      statusService,
      statusIndex: 1,
      created: issueTimeIso,
    });

    // 2. TSA-timestamped sealed credential issued BEFORE compromise
    const tsaOld = issueSealedCredential({
      payload: drafts[1]!,
      keyPair: luKp,
      statusService,
      statusIndex: 2,
      created: issueTimeIso,
      tsa: { authority: tsa, timestampIso: issueTimeIso },
    });

    // Key is compromised on Aug 1
    trustedList.markCompromised(luKp.verificationMethod, compromiseTimeMs);

    // 3. Attacker steals key on Aug 5 and tries to BACKDATE validFrom & created to June 20
    const backdatedForgery = issueSealedCredential({
      payload: drafts[2]!,
      keyPair: luKp,
      statusService,
      statusIndex: 3,
      created: issueTimeIso,
      tsa: { authority: tsa, timestampIso: postCompromiseTimeIso }, // TSA refuses to backdate!
    });

    // Plain baseline CANNOT trust old credential without an independent timestamp
    expect(
      verifySealedCredential(plainOld, { trustedList, statusServices, nowMs: checkNowMs }).code,
    ).toBe("KeyCompromised");

    // TSA variant preserves genuine pre-compromise credential
    expect(
      verifySealedCredential(tsaOld, { trustedList, statusServices, tsa, nowMs: checkNowMs }).code,
    ).toBe("Verified");

    // TSA variant rejects backdated forgery whose TSA timestamp is after compromise
    expect(
      verifySealedCredential(backdatedForgery, {
        trustedList,
        statusServices,
        tsa,
        nowMs: checkNowMs,
      }).code,
    ).toBe("KeyCompromised");
  });
});
