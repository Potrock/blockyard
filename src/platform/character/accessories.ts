import { PixelModel } from '../api/pixel-model';

/** The free Locker pieces use the same painted cells as game rewards. */
export function redCap() {
  const cap = new PixelModel()
    .box(-18, -8, -18, 36, 14, 36, '#c63142', 8)
    .box(-17, -5, -17, 34, 12, 34, '#e54442', 7)
    .box(-18, -10, -18, 36, 5, 36, '#991f37', 3)
    .box(-18, -8, -18, 36, 3, 36, '#ce2c39', 3)
    .box(-16, 4, -14, 32, 3, 28, '#ee5147', 7)
    .box(-1, 6, -12, 2, 1, 24, '#c5353e')
    .box(-13, 6, -1, 26, 1, 2, '#c5353e')
    .box(-2, 7, -2, 4, 2, 4, '#8b2432', 1)
    .pair(7, 2, 15, 2, 2, 2, '#f77854', 1)
    .pair(7, 2, -17, 2, 2, 2, '#842339', 1)
    // Sandwich brim and canvas edge.
    .box(-16, -10, 12, 32, 2, 17, '#772536', 6)
    .box(-16, -9, 12, 32, 2, 17, '#f8734b', 6)
    .box(-16, -8, 12, 32, 2, 17, '#e8393c', 6)
    .box(-14, -6, 15, 28, 1, 12, '#ef4f42', 5)
    .box(-5, -6, 16, 10, 10, 3, '#9d2434', 2);
  cap.stamp(-4, -5, 19, ['...ww...', '.wwwwww.', 'wwwwwwww', 'ywwwwwwp', 'yyyypppp', 'yyyypppp', '.yyyppp.', '...yp...'], {
    w: '#fff9d2',
    y: '#ffd96e',
    p: '#ff904a',
  });
  return cap.build();
}

export function blueKnit() {
  const hat = new PixelModel()
    .box(-18, -11, -18, 36, 18, 36, '#194b89', 9)
    .box(-16, -5, -16, 32, 14, 32, '#2863ae', 9)
    .box(-13, 3, -13, 26, 7, 26, '#3777c6', 8)
    .box(-19, -12, -19, 38, 8, 38, '#367dce', 3)
    .box(-19, -12, -19, 38, 2, 38, '#1b508a', 2)
    .box(-19, -6, -19, 38, 2, 38, '#75bbed', 2);
  for (let i = -14; i < 16; i += 3) {
    for (const z of [-20, 19]) hat.box(i, -10, z, 1, 5, 1, '#589ce0');
    for (const x of [-20, 19]) hat.box(x, -10, i, 1, 5, 1, '#538dda');
  }
  for (let i = -12; i <= 12; i += 6) {
    for (const z of [-18, 17]) hat.box(i - 1, -2, z, 2, 3, 1, '#8bbef4', 1);
    for (const x of [-18, 17]) hat.box(x, -2, i - 1, 1, 3, 2, '#8bbef4', 1);
  }
  return hat
    .box(-5, 8, -5, 10, 9, 10, '#e8eeff', 5)
    .box(-4, 11, -5, 8, 7, 9, '#fff7ec', 4)
    .box(-6, 11, -2, 12, 3, 4, '#f0f6ff', 2)
    .box(6, -13, 18, 7, 8, 3, '#ad4e29', 1)
    .box(7, -12, 21, 5, 6, 1, '#ffad46')
    .stamp(7, -10, 22, ['..a..', '.a.a.', 'a...a'], { a: '#512f33' })
    .build();
}

export function headphones() {
  const shell = '#242841',
    edge = '#545d7b',
    coral = '#ff5366';
  const m = new PixelModel()
    .box(-19, 0, -4, 38, 4, 8, shell, 2)
    .box(-15, 3, -4, 30, 2, 8, edge, 2)
    .box(-12, 0, -4, 24, 2, 8, '#784157', 1)
    .pair(17, -13, -3, 4, 16, 6, shell, 2)
    .pair(18, -10, -2, 3, 11, 4, edge, 1)
    .pair(18, -9, -4, 3, 3, 8, coral, 1)
    .pair(16, -24, -8, 5, 15, 16, '#161c30', 5)
    .pair(19, -23, -7, 5, 13, 14, edge, 4)
    .pair(21, -22, -6, 4, 11, 12, '#bb3456', 4)
    .pair(24, -21, -5, 2, 9, 10, shell, 3)
    .pair(21, -20, 5, 2, 4, 2, '#91e5ee', 1);
  for (const [z, h] of [
    [-4, 3],
    [-2, 5],
    [0, 7],
    [2, 3],
  ])
    m.pair(26, -17 - (h >> 1), z, 1, h, 1, { color: coral, glow: true });
  return m.build();
}

export function backpack() {
  const canvas = '#a65730',
    seam = '#5c3232',
    tan = '#df8946',
    trim = '#ffb651',
    brass = '#ffda79';
  const bag = new PixelModel()
    .box(-12, -32, -1, 24, 30, 13, canvas, 4)
    .box(-12, -32, 0, 24, 5, 13, seam, 2)
    .box(-11, -30, 1, 22, 2, 13, '#884534', 1)
    .pair(11, -27, 1, 4, 12, 9, '#783834', 2)
    .pair(11, -20, 1, 4, 5, 10, tan, 1)
    .pair(13, -22, 10, 1, 4, 1, trim)
    .box(-10, -27, 10, 20, 12, 6, '#713b30', 2)
    .box(-9, -25, 11, 18, 9, 6, '#ae5934', 2)
    .box(-9, -19, 15, 18, 2, 3, trim, 1)
    .box(3, -22, 17, 2, 4, 2, brass, 1)
    .box(-13, -15, -1, 26, 14, 15, '#693438', 3)
    .box(-13, -13, -1, 26, 12, 16, tan, 3)
    .box(-10, -13, 14, 20, 2, 2, trim, 1)
    // Canvas bedroll, two dark webbing straps and brass fittings.
    .box(-15, -5, 0, 30, 8, 10, '#226e70', 4)
    .box(-14, 1, 1, 28, 3, 8, '#3eb29c', 2)
    .pair(14, -4, 1, 2, 6, 8, '#5bc9a9', 3)
    .pair(15, -3, 2, 2, 4, 6, '#27666d', 2)
    .pair(16, -2, 4, 1, 2, 2, '#5cb698', 1)
    .pair(6, -6, -1, 3, 10, 12, seam, 2)
    .pair(6, -18, 12, 3, 17, 5, seam, 1)
    .pair(6, -12, 16, 2, 10, 1, '#a45235')
    .pair(5, -15, 16, 5, 5, 2, brass, 1)
    .pair(6, -14, 17, 3, 3, 1, '#66353c')
    .pair(7, -13, 18, 1, 2, 1, trim)
    .box(-5, -12, 14, 10, 8, 2, '#204667', 2);
  bag.stamp(-4, -11, 16, ['.....s..', '..w.....', '.www..w.', '.ata.aaa', 'aataaaaa', 'tttttttt'], {
    s: '#ffbb50',
    w: '#fff7da',
    a: '#4ac6a6',
    t: '#187179',
  });
  return bag.build();
}
