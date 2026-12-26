/** Yahoo streamer PricingData, decoded without a protobuf library. */

export type PricingTick = {
  symbol: string;
  price: number;
  time: number;
  change?: number;
  changePct?: number;
  /** 0 pre, 1 regular, 2 post, 3 extended/overnight. */
  marketHours?: number;
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let out = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]);
    const b = B64.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0;
    const d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    bytes[out++] = (n >> 16) & 255;
    if (i + 2 < clean.length) bytes[out++] = (n >> 8) & 255;
    if (i + 3 < clean.length) bytes[out++] = n & 255;
  }
  return bytes.subarray(0, out);
}

export function encodeBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    text += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    text += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    text += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return text;
}

const zigzag = (value: bigint) => (value >> 1n) ^ -(value & 1n);

function readVarint(bytes: Uint8Array, start: number): { value: bigint; next: number } {
  let value = 0n;
  let shift = 0n;
  let i = start;
  while (i < bytes.length) {
    const byte = bytes[i++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: i };
    shift += 7n;
  }
  throw new Error('truncated protobuf');
}

function writeVarint(value: bigint): number[] {
  const out: number[] = [];
  let n = value;
  while (n > 0x7fn) {
    out.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  out.push(Number(n));
  return out;
}

const SINT64 = new Set([3, 9, 14, 19, 20, 21, 22, 24, 26, 27, 28, 29]);

/** Reads the fields StockWatch needs from a base64 PricingData message. */
export function decodePricingData(message: string): PricingTick | null {
  try {
    const bytes = decodeBase64(message);
    let i = 0;
    const tick: Partial<PricingTick> = {};
    while (i < bytes.length) {
      const tag = readVarint(bytes, i);
      i = tag.next;
      const field = Number(tag.value >> 3n);
      const wire = Number(tag.value & 7n);
      if (wire === 0) {
        const raw = readVarint(bytes, i);
        i = raw.next;
        const value = SINT64.has(field) ? zigzag(raw.value) : raw.value;
        if (field === 3) tick.time = Number(value);
        if (field === 7) tick.marketHours = Number(value);
      } else if (wire === 1) {
        i += 8;
      } else if (wire === 2) {
        const len = readVarint(bytes, i);
        i = len.next;
        const slice = bytes.subarray(i, i + Number(len.value));
        i += Number(len.value);
        if (field === 1) tick.symbol = new TextDecoder().decode(slice);
      } else if (wire === 5) {
        const view = new DataView(bytes.buffer, bytes.byteOffset + i, 4);
        const value = view.getFloat32(0, true);
        i += 4;
        if (field === 2) tick.price = value;
        if (field === 8) tick.changePct = value;
        if (field === 12) tick.change = value;
      } else {
        return null;
      }
    }
    if (!tick.symbol || tick.price === undefined || tick.time === undefined) return null;
    return tick as PricingTick;
  } catch {
    return null;
  }
}

/** Builds a PricingData payload for tests and the end-to-end stream mock. */
export function encodePricingData(tick: PricingTick): string {
  const parts: number[] = [];
  const bytes = new TextEncoder().encode(tick.symbol);
  parts.push(0x0a, bytes.length, ...bytes);
  const price = new Uint8Array(4);
  new DataView(price.buffer).setFloat32(0, tick.price, true);
  parts.push(0x15, ...price);
  const time = BigInt(tick.time);
  const zz = (time << 1n) ^ (time >> 63n);
  parts.push(0x18, ...writeVarint(zz < 0n ? zz + (1n << 64n) : zz));
  if (tick.marketHours !== undefined) parts.push(0x38, ...writeVarint(BigInt(tick.marketHours)));
  if (tick.changePct !== undefined) {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setFloat32(0, tick.changePct, true);
    parts.push(0x45, ...buf);
  }
  if (tick.change !== undefined) {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setFloat32(0, tick.change, true);
    parts.push(0x65, ...buf);
  }
  return encodeBase64(Uint8Array.from(parts));
}
