export type EarningsSurprise = {
  quarterEnd: string;
  reported?: string;
  epsActual?: number;
  epsEstimate?: number;
  revenueActual?: number;
  revenueEstimate?: number;
};

export type EarningsResult = 'Beat' | 'Miss' | 'Met';

const daysBetween = (from: string, to: string) => Math.abs(Date.parse(to) - Date.parse(from)) / 86_400_000;

export function earningsResult(actual: number, estimate: number): EarningsResult {
  if (actual > estimate) return 'Beat';
  if (actual < estimate) return 'Miss';
  return 'Met';
}

/** Pairs a reported quarter with Yahoo or StockAnalysis figures for the same period. */
export function matchSurprise(
  surprises: EarningsSurprise[],
  quarterEnd: string | undefined,
  released: string,
): EarningsSurprise | undefined {
  if (quarterEnd) {
    const byQuarter = surprises.find((row) => daysBetween(row.quarterEnd, quarterEnd) <= 10);
    if (byQuarter) return byQuarter;
  }
  return surprises.find((row) => row.reported !== undefined && daysBetween(row.reported, released) <= 5);
}

export function mergeSurprises(primary: EarningsSurprise[], extra: EarningsSurprise[]): EarningsSurprise[] {
  const merged = primary.map((row) => ({ ...row }));
  for (const row of extra) {
    const existing = merged.find((entry) => daysBetween(entry.quarterEnd, row.quarterEnd) <= 10);
    if (!existing) {
      merged.push({ ...row });
      continue;
    }
    existing.epsActual ??= row.epsActual;
    existing.epsEstimate ??= row.epsEstimate;
    existing.revenueActual ??= row.revenueActual;
    existing.revenueEstimate ??= row.revenueEstimate;
    existing.reported ??= row.reported;
  }
  return merged;
}
