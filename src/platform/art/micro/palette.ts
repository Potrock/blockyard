/** Marine enamel, metalwork, sailcloth and hardwoods. */
export const steel = 0x203449,
  navy = 0x17405a,
  teal = 0x085971,
  gold = 0xeaa84b,
  brass = 0xb26a2f,
  red = 0xf85023,
  cream = 0xfff3cf,
  white = 0xfffcee;
export const wood = 0xb66532,
  oak = 0xdc9450,
  timber = 0x804327,
  bark = 0x623d2d;
export const stone = [0xe0cba1, 0xe3cfa8, 0xd2b58f, 0xcbb492];
export const turf = [0x98be42, 0xa6c441, 0x90b336, 0x85ae38];

/** Local seeds keep each sculpture independent of the order in which it comes into view. */
export function gardenNoise(seed: number) {
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = <T>(set: readonly T[]) => set[Math.floor(sample() * set.length)];
  const integer = (a: number, b: number) => a + Math.floor(sample() * (b - a + 1));
  return { sample, pick, integer };
}
