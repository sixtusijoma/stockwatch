import { describe, expect, it } from 'vitest';
import { decodeBase64, decodePricingData, encodeBase64, encodePricingData } from '../src/logic/pricing-data';

describe('PricingData', () => {
  it('round-trips a tick through the dependency-free codec', () => {
    const tick = { symbol: 'AAPL', price: 273.45, time: 1_798_308_431_000, change: 1.2, changePct: 0.44, marketHours: 1 };
    expect(decodePricingData(encodePricingData(tick))).toMatchObject({
      symbol: 'AAPL',
      time: tick.time,
      marketHours: 1,
    });
    expect(decodePricingData(encodePricingData(tick))?.price).toBeCloseTo(273.45, 2);
  });

  it('reads a pre-market hours flag and ignores a truncated payload', () => {
    const encoded = encodePricingData({ symbol: 'AAPL', price: 270, time: 1000, marketHours: 0 });
    expect(decodePricingData(encoded)?.marketHours).toBe(0);
    expect(decodePricingData('%%%')).toBeNull();
    expect(decodePricingData(encodeBase64(Uint8Array.from([0x0a, 0x01])))).toBeNull();
  });

  it('encodes and decodes base64 without padding surprises', () => {
    const bytes = Uint8Array.from([1, 2, 3, 4, 5]);
    expect([...decodeBase64(encodeBase64(bytes))]).toEqual([1, 2, 3, 4, 5]);
  });
});
