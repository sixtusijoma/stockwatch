/** Splits a formatted price so only the digits that changed can flash, matching Yahoo Finance. */
export function changedDigits(previous: string, next: string): { stable: string; changed: string } {
  const limit = Math.min(previous.length, next.length);
  let index = 0;
  while (index < limit && previous[index] === next[index]) index += 1;
  return { stable: next.slice(0, index), changed: next.slice(index) };
}

/** Changed digits flash immediately, then fade back to the regular text color over this duration. */
export const FLASH_MS = 1000;
