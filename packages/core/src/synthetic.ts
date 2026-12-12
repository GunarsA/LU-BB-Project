import { Faker, lv, en } from "@faker-js/faker";
import { utf8ToBytes } from "./bytes";
import { createCredential, type RandomBytesFn } from "./credential";
import { sha256Bytes } from "./hash";
import type { Achievement, CredentialPayload } from "./schema";

const PROGRAMMES: readonly Achievement[] = [
  { award: "Master of Science in Computer Science", programme: "Computer Science", eqfLevel: 7 },
  { award: "Bachelor of Science in Computer Science", programme: "Computer Science", eqfLevel: 6 },
  { award: "Master of Science in Information Technology", programme: "Information Technology", eqfLevel: 7 },
  { award: "Bachelor of Science in Software Engineering", programme: "Software Engineering", eqfLevel: 6 },
  { award: "Master of Business Administration", programme: "Business Administration", eqfLevel: 7 },
  { award: "Bachelor of Arts in Law", programme: "Law", eqfLevel: 6 },
  { award: "Master of Science in Medicine", programme: "Medicine", eqfLevel: 7 },
  { award: "Bachelor of Science in Civil Engineering", programme: "Civil Engineering", eqfLevel: 6 },
];

/**
 * Creates a deterministic pseudo-random byte stream from a string/number seed (SHA-256 CTR).
 * STRICTLY FOR TESTS AND BENCHMARKS — never use for production credential salts.
 */
export function createSeededRng(seed: string | number): RandomBytesFn {
  let counter = 0;
  const seedStr = String(seed);
  return (length: number): Uint8Array => {
    const out = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      const block = sha256Bytes(utf8ToBytes(`seeded-rng:${seedStr}:${counter++}`));
      const take = Math.min(block.length, length - offset);
      out.set(block.subarray(0, take), offset);
      offset += take;
    }
    return out;
  };
}

export interface SyntheticCohortOptions {
  chainId: number;
  registry: string;
  institutionId: number;
  institutionName: string;
  size: number;
  seed?: number;
  validFrom?: string;
}

/**
 * Generates a deterministic cohort of synthetic Latvian academic credentials
 * (including Latvian diacritics such as ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž).
 */
export function generateSyntheticCohort(options: SyntheticCohortOptions): CredentialPayload[] {
  const seed = options.seed ?? 20261019;
  const validFrom = options.validFrom ?? "2026-06-20T00:00:00Z";
  const faker = new Faker({ locale: [lv, en] });
  faker.seed(seed);
  const rng = createSeededRng(`cohort:${options.institutionId}:${seed}`);

  const results: CredentialPayload[] = [];
  for (let i = 0; i < options.size; i++) {
    const sex = faker.person.sexType();
    const first = faker.person.firstName(sex);
    const last = faker.person.lastName(sex);
    const achievement = PROGRAMMES[i % PROGRAMMES.length]!;
    results.push(
      createCredential({
        chainId: options.chainId,
        registry: options.registry,
        institutionId: options.institutionId,
        institutionName: options.institutionName,
        recipientName: `${first} ${last}`,
        achievement,
        validFrom,
        syntheticData: true,
        rng,
      }),
    );
  }
  return results;
}
