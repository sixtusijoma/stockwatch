import type { AssetKind } from './types';

const SESSIONS = 20;

export type Move =
  | { kind: 'calm' }
  | { kind: 'volatile'; reason: 'threshold' }
  | { kind: 'volatile'; reason: 'unusual'; averagePct: number };

const thresholdPct = (kind: AssetKind) => (kind === 'crypto' ? 5 : 3);

/**
 * @param dailyCloses daily closes, oldest first, ending with the session being judged.
 */
export function assessMove(kind: AssetKind, changePct: number, dailyCloses: number[]): Move {
  const size = Math.abs(changePct);
  if (size >= thresholdPct(kind)) return { kind: 'volatile', reason: 'threshold' };

  const prior = dailyCloses.slice(0, -1).slice(-(SESSIONS + 1));
  if (prior.length <= SESSIONS) return { kind: 'calm' };
  const moves = prior.slice(1).map((close, i) => Math.abs(close / prior[i] - 1) * 100);
  const averagePct = moves.reduce((sum, move) => sum + move, 0) / moves.length;
  return size > 2 * averagePct ? { kind: 'volatile', reason: 'unusual', averagePct } : { kind: 'calm' };
}
