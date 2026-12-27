import { describe, expect, it } from 'vitest';
import { changedDigits, FLASH_MS } from '../src/logic/flash';

describe('changedDigits', () => {
  it('keeps the shared prefix and flashes from the first differing digit', () => {
    expect(changedDigits('$273.45', '$273.50')).toEqual({ stable: '$273.', changed: '50' });
    expect(changedDigits('$273.50', '$273.45')).toEqual({ stable: '$273.', changed: '45' });
    expect(changedDigits('7,430.93', '7,431.02')).toEqual({ stable: '7,43', changed: '1.02' });
    expect(changedDigits('0.031986', '0.031990')).toEqual({ stable: '0.0319', changed: '90' });
  });

  it('flashes the whole string when nothing is shared, and nothing when the text is unchanged', () => {
    expect(changedDigits('$1.00', '$2.00')).toEqual({ stable: '$', changed: '2.00' });
    expect(changedDigits('$1.00', '$1.00')).toEqual({ stable: '$1.00', changed: '' });
  });

  it('fades the flash back to the regular price over one second', () => {
    expect(FLASH_MS).toBe(1000);
  });
});
