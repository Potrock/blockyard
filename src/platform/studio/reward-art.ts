import { PixelModel } from '../api/pixel-model';

// The same identity colours carry across the two prizes. Dark enamel
// keeps the theme swatch legible against gold, even at sunset.
const bronze = '#944225',
  copper = '#d56b26',
  gold = '#ffaf27',
  light = '#ffda5d',
  glint = '#fff3b3';
const ink = '#192344',
  leather = '#5c3040';

export function prizeCrown(accent: string) {
  const cap = new PixelModel()
    // Velvet lining, lower lip and enamel band.
    .box(-18, -7, -18, 36, 10, 36, '#632641', 4)
    .box(-17, -3, -17, 34, 8, 34, '#9d2642', 6)
    .box(-14, 1, -14, 28, 5, 28, '#c53b48', 5)
    .box(-20, -6, -20, 40, 3, 40, bronze, 3)
    .box(-20, -5, -20, 40, 2, 40, light, 3)
    .box(-19, -3, -19, 38, 6, 38, copper, 3)
    .box(-19, -2, -19, 38, 4, 38, '#722945', 3)
    .box(-20, 1, -20, 40, 3, 40, gold, 3)
    .box(-20, 3, -20, 40, 1, 40, light, 3)
    .box(-17, 3, -17, 34, 1, 34, '#90213a', 3);

  // The corner points are shorter than the four centre crests.
  for (const z of [-18, 13]) {
    cap
      .pair(13, 2, z, 5, 5, 5, copper, 1)
      .pair(14, 4, z, 4, 5, 5, gold, 1)
      .pair(13, 7, z, 5, 5, 5, light, 2)
      .pair(14, 10, z + 1, 3, 2, 3, glint, 1);
  }
  for (const front of [true, false]) {
    const z = front ? 15 : -19;
    const x = z;
    cap
      .box(-8, 3, z, 16, 3, 4, copper, 1)
      .box(-6, 5, z, 12, 3, 4, gold, 1)
      .box(-4, 7, z, 8, 4, 4, light, 1)
      .box(-3, 10, z, 6, 3, 4, light, 1)
      .box(-3, 12, z - 1, 6, 5, 6, gold, 2)
      .box(-2, 15, z, 4, 2, 4, glint, 1)
      .box(x, 3, -7, 4, 3, 14, copper, 1)
      .box(x, 5, -5, 4, 3, 10, gold, 1)
      .box(x, 7, -3, 4, 5, 6, light, 1)
      .box(x - 1, 10, -3, 6, 5, 6, gold, 2)
      .box(x, 13, -2, 4, 2, 4, glint, 1)
      .pair(8, -2, front ? 19 : -20, 4, 4, 1, light, 2)
      .pair(9, -1, front ? 20 : -21, 2, 2, 1, glint, 1);
  }
  cap
    .pair(19, -2, -3, 2, 7, 6, bronze, 2)
    .pair(20, -1, -2, 2, 5, 4, accent, 2)
    .pair(21, 1, 0, 1, 2, 1, glint)
    .box(-5, 0, -20, 10, 5, 2, gold, 2)
    .box(-3, 1, -21, 6, 5, 2, ink, 2)
    .box(-2, 2, -22, 4, 3, 2, accent, 1)
    // Jewel setting, raised above the crown's band.
    .disc(0, 3, 18, 7, 3, bronze)
    .disc(0, 4, 20, 6, 2, light)
    .disc(0, 4, 21, 5, 2, ink)
    .stamp(-4, 0, 23, ['...aa...', '..waaa..', '.wwwaaa.', 'awwaaaaa', 'aaaasaaa', '.aaasaa.', '..aass..', '...ss...'], {
      s: '#39537f',
      a: accent,
      w: { color: '#fffbdc', glow: true },
    });
  return cap.build();
}

/** A chartered explorer's pack with a compass, enamel studs and a rolled
 * map on the side. Size the body for the shoulders of the shared rig. */
export function prizePack(accent: string) {
  const navy = '#27395d',
    cloth = '#335885',
    edge = '#5284ad',
    tan = '#b76338',
    seam = '#633641';
  const bag = new PixelModel()
    // Pad and handle on the body side.
    .box(-12, -31, -1, 24, 31, 12, ink, 4)
    .box(-10, -30, 3, 20, 27, 11, cloth, 3)
    .pair(3, -2, 1, 3, 6, 3, leather, 1)
    .box(-6, 2, 1, 12, 3, 3, tan, 1)
    .box(-4, 4, 1, 8, 1, 3, '#ec9c4e')
    // Reinforced leather base and brass studs.
    .box(-13, -32, 0, 26, 6, 14, leather, 2)
    .box(-13, -30, 1, 26, 3, 14, tan, 1)
    .box(-12, -28, 14, 24, 1, 1, '#e08240')
    .pair(9, -30, 15, 2, 2, 1, light, 1)
    // Small side pouch and the rolled map in a leather sleeve.
    .box(-16, -26, 1, 6, 15, 10, navy, 2)
    .box(-17, -20, 0, 6, 6, 12, leather, 2)
    .box(-17, -18, 0, 6, 5, 12, tan, 2)
    .box(-16, -20, 11, 3, 4, 2, gold, 1)
    .box(-16, -17, 12, 3, 1, 1, light)
    .box(10, -28, 1, 7, 15, 9, seam, 2)
    .box(11, -25, 1, 6, 11, 9, tan, 2)
    .box(11, -15, 3, 5, 14, 5, '#ffdc92', 2)
    .box(12, -8, 4, 4, 8, 4, '#fff2c1', 1)
    .box(13, -1, 5, 2, 1, 2, copper)
    .box(10, -10, 2, 7, 3, 7, accent, 1)
    .box(10, -18, 0, 8, 5, 11, leather, 2)
    .box(11, -16, 0, 7, 2, 11, gold, 1)
    // The main flap is enamel edged with a stitched band.
    .box(-12, -17, 1, 24, 17, 14, ink, 3)
    .box(-12, -15, 2, 24, 15, 14, accent, 3)
    .box(-10, -13, 12, 20, 11, 5, navy, 2)
    .box(-9, -6, 16, 18, 2, 1, edge)
    .box(-9, -12, 17, 18, 1, 1, edge)
    .pair(6, -26, 11, 4, 26, 6, seam, 1)
    .pair(6, -23, 16, 3, 20, 2, tan, 1)
    .pair(5, -22, 17, 6, 6, 2, gold, 1)
    .pair(6, -21, 18, 4, 4, 1, leather)
    .pair(7, -19, 19, 2, 3, 1, light)
    .pair(7, -25, 17, 2, 2, 1, gold, 1);
  for (let i = 0; i < 3; i++) bag.pair(7, -13 + i * 4, 18, 1, 2, 1, '#ffbc78');
  // Compass with a bright north needle. A dark outline holds the shape
  // even when the theme accent is nearly the colour of the brass rim.
  bag
    .disc(0, -15, 14, 8, 3, ink)
    .disc(0, -15, 16, 7, 3, bronze)
    .disc(0, -14, 17, 7, 3, light)
    .disc(0, -14, 19, 6, 2, gold)
    .disc(0, -14, 20, 5, 2, ink)
    .stamp(
      -5,
      -19,
      22,
      [
        '....aa....',
        '....wa....',
        '...wwaa...',
        '..awwaaa..',
        'awwwgyaaaa',
        'aaayggaaaa',
        '..aayyaa..',
        '...ayya...',
        '....yy....',
        '....yy....',
      ],
      { a: accent, w: { color: '#fffcd7', glow: true }, y: '#ff6a37', g: light },
    );
  return bag.build();
}
