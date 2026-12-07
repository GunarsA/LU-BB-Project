import { ANVIL_DEMO_KEYS, type DeploymentManifest } from "@lu-bc/core";
import type { Address, Hex } from "viem";

export type DemoRoleCategory = "verifier" | "issuer" | "authority" | "consortium" | "outsider";

export interface DemoRole {
  id: string;
  label: string;
  shortLabel: string;
  category: DemoRoleCategory;
  description: string;
  address?: Address;
  privateKey?: Hex;
  institutionId?: number;
  countryCode?: string;
}

export function buildDemoRoles(manifest: DeploymentManifest): DemoRole[] {
  return [
    {
      id: "verifier",
      label: "Public Verifier (Read-Only · No Wallet)",
      shortLabel: "Public Verifier",
      category: "verifier",
      description: "Zero-fee read-only verification via eth_call; requires no keys or account.",
    },
    {
      id: "lu",
      label: "University of Latvia (Issuer #1 · LV)",
      shortLabel: "University of Latvia",
      category: "issuer",
      description: "Accredited Latvian university (initial key K1).",
      address: manifest.universityOfLatviaKey as Address,
      privateKey: ANVIL_DEMO_KEYS.universityOfLatvia,
      institutionId: manifest.universityOfLatviaId,
      countryCode: "LV",
    },
    {
      id: "rtu",
      label: "Riga Technical University (Issuer #2 · LV)",
      shortLabel: "Riga Technical University",
      category: "issuer",
      description: "Accredited Latvian university (cannot revoke LU batches).",
      address: manifest.rigaTechnicalUniversityKey as Address,
      privateKey: ANVIL_DEMO_KEYS.rigaTechnicalUniversity,
      institutionId: manifest.rigaTechnicalUniversityId,
      countryCode: "LV",
    },
    {
      id: "vu",
      label: "Vilnius University (Issuer #3 · LT)",
      shortLabel: "Vilnius University",
      category: "issuer",
      description: "Accredited Lithuanian university (under SKVC jurisdiction).",
      address: manifest.vilniusUniversityKey as Address,
      privateKey: ANVIL_DEMO_KEYS.vilniusUniversity,
      institutionId: manifest.vilniusUniversityId,
      countryCode: "LT",
    },
    {
      id: "lu-backup",
      label: "LU Backup Key (Post-Rotation K2)",
      shortLabel: "LU Backup Key (K2)",
      category: "issuer",
      description: "Standby key for demonstrating key rotation (K1 → K2) by AIC.",
      address: manifest.luBackupKey as Address,
      privateKey: ANVIL_DEMO_KEYS.luBackup,
      institutionId: manifest.universityOfLatviaId,
      countryCode: "LV",
    },
    {
      id: "outsider",
      label: "Unauthorized Outsider (Negative Test)",
      shortLabel: "Unauthorized Outsider",
      category: "outsider",
      description: "Unregistered account for demonstrating smart-contract access control reverts.",
      address: manifest.outsider as Address,
      privateKey: ANVIL_DEMO_KEYS.outsider,
    },
    {
      id: "aic",
      label: "AIC — Latvian Accreditation Authority (LV)",
      shortLabel: "AIC (LV Authority)",
      category: "authority",
      description: "Tier-1 authority scoped strictly to Latvian (LV) institutions.",
      address: manifest.authorityLV as Address,
      privateKey: ANVIL_DEMO_KEYS.authorityLV,
      countryCode: "LV",
    },
    {
      id: "skvc",
      label: "SKVC — Lithuanian Accreditation Authority (LT)",
      shortLabel: "SKVC (LT Authority)",
      category: "authority",
      description: "Tier-1 authority scoped strictly to Lithuanian (LT) institutions.",
      address: manifest.authorityLT as Address,
      privateKey: ANVIL_DEMO_KEYS.authorityLT,
      countryCode: "LT",
    },
    {
      id: "signer0",
      label: "Consortium Multi-Sig Signer 0 (1 of 3)",
      shortLabel: "Consortium Signer 0",
      category: "consortium",
      description: "Tier-0 2-of-3 consortium governance signer.",
      address: manifest.signer0 as Address,
      privateKey: ANVIL_DEMO_KEYS.signer0,
    },
    {
      id: "signer1",
      label: "Consortium Multi-Sig Signer 1 (2 of 3)",
      shortLabel: "Consortium Signer 1",
      category: "consortium",
      description: "Tier-0 2-of-3 consortium governance signer.",
      address: manifest.signer1 as Address,
      privateKey: ANVIL_DEMO_KEYS.signer1,
    },
    {
      id: "signer2",
      label: "Consortium Multi-Sig Signer 2 (3 of 3)",
      shortLabel: "Consortium Signer 2",
      category: "consortium",
      description: "Tier-0 2-of-3 consortium governance signer.",
      address: manifest.signer2 as Address,
      privateKey: ANVIL_DEMO_KEYS.signer2,
    },
  ];
}
