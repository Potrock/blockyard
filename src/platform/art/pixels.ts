/** Blend two six-digit sRGB colours channel by channel. */
export function mixHex(a: string, b: string, t: number) {
  t = Math.max(0, Math.min(1, t));
  const x = parseInt(a.slice(1), 16),
    y = parseInt(b.slice(1), 16);
  const channel = (s: number) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t);
  return '#' + ((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0');
}

export function mix32(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb_352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846c_a68b);
  x ^= x >>> 16;
  return x >>> 0;
}

export function hash3(x: number, y: number, z: number, seed: number): number {
  let h = mix32(Math.imul(seed, 0x9e37_79b9) ^ 0x2545_f491);
  h = mix32(h ^ Math.imul(x, 0x85eb_ca77));
  h = mix32(h ^ Math.imul(y, 0xc2b2_ae3d));
  return mix32(h ^ Math.imul(z, 0x27d4_eb2f));
}
