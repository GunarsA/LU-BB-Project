import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function escapeCsvCell(value: string | number | boolean | bigint | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function writeCsv<T extends object>(
  filePath: string,
  headers: readonly (keyof T & string)[],
  rows: readonly T[],
): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      headers
        .map((h) =>
          escapeCsvCell(row[h] as string | number | boolean | bigint | null | undefined),
        )
        .join(","),
    );
  }
  writeFileSync(filePath, lines.join("\n") + "\n", "utf8");
}

export function percentile(sortedValues: readonly number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return sortedValues[idx]!;
}

export function summarizeSamples(samples: readonly number[]): {
  median: number;
  p95: number;
  mean: number;
  min: number;
  max: number;
  count: number;
} {
  if (samples.length === 0) {
    return { median: 0, p95: 0, mean: 0, min: 0, max: 0, count: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    median: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    mean: sum / sorted.length,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    count: sorted.length,
  };
}

export function round(n: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
