import { defineMeta, PixelModel, sailingControls } from '@platform';
import cover from './cover.webp?url';

function sunCompass() {
  const m = new PixelModel(),
    brass = '#e88a32',
    bright = '#ffdb6b',
    leather = '#6e3830',
    light = '#fff39e',
    sea = '#38c8d4';
  // Leather shoulder straps, a fob and a deep brass housing.
  return m
    .pair(13, -40, -2, 5, 40, 5, leather, 2)
    .pair(14, -37, 2, 1, 36, 1, '#ae5734')
    .pair(12, -9, 1, 7, 4, 3, bright, 1)
    .box(-6, -13, 2, 12, 14, 5, brass, 4)
    .box(-4, -10, 6, 8, 9, 2, bright, 4)
    .box(-2, -8, 6, 4, 5, 3, leather, 2)
    .box(-4, -15, 1, 8, 6, 9, '#a65730', 1)
    .disc(0, -29, 0, 21, 7, leather)
    .disc(0, -29, 7, 21, 4, brass)
    .disc(0, -29, 11, 20, 3, bright)
    .disc(0, -29, 14, 18, 1, '#a64e31')
    .disc(0, -29, 15, 17, 2, '#10406a')
    .disc(0, -29, 16, 15, 1, '#105580')
    .pair(16, -31, 13, 5, 4, 4, bright, 1)
    .pair(12, -44, 12, 3, 3, 4, light, 1)
    .pair(12, -17, 12, 3, 3, 4, light, 1)
    .box(-2, -50, 13, 4, 5, 4, bright, 1)
    .box(-2, -13, 13, 4, 5, 4, light, 1)
    .stamp(
      -14,
      -43,
      16,
      [
        '......gg......',
        '...t..gg..t..r',
        '.t....tt...rr.',
        '....t.tt..rrr.',
        '..t...tt.rrb.t',
        '......ttrrbb..',
        'ggtttttrrbttgg',
        'ggttttwwttttgg',
        '..t..wwct.....',
        '....wwcgt...t.',
        '..twwc.tt.t...',
        '..ww..tt...t..',
        '.w.t..gg.t....',
        '......gg......',
      ],
      { g: bright, t: sea, w: '#fff7d9', c: '#8de1ea', r: '#ff6035', b: '#d83638' },
      1,
      2,
    )
    .box(-4, -33, 17, 8, 8, 3, brass, 2)
    .box(-3, -32, 19, 6, 6, 3, light, 1)
    .box(-2, -31, 20, 4, 4, 3, { color: '#37e8eb', glow: true }, 2)
    .build();
}

export default defineMeta({
  id: 'sunwake',
  title: 'Sunwake Isles',
  tagline: 'Sail together. Salvage the lost sunstones and light the archipelago.',
  tags: ['Co-op', 'Exploration', 'Sailing', 'Survival'],
  accent: '#ffcd68',
  cover,
  ...sailingControls,
  instances: true,
  wardrobe: [
    { name: 'Navigator', uniform: { top: 'camp', topColor: '#13677b', accent: '#f46b3e', emblem: 'compass', gloves: 'fingerless', gloveColor: '#743e34', neckwear: 'bandana', trim: '#ffdb7e', bottom: 'shorts', bottomColor: '#263653', shoes: 'boots' } },
    { name: 'Harbour master', uniform: { top: 'jacket', topColor: '#193956', accent: '#f6bd52', hat: 'brim', hatColor: '#213854', trim: '#ffd792', gloves: 'leather', gloveColor: '#733f2e', shoes: 'boots', neckwear: 'scarf' } },
    { name: 'Naturalist', uniform: { top: 'aloha', topColor: '#e75a3a', accent: '#fff2ce', outerwear: 'none', bottom: 'shorts', gloves: 'bare', gloveColor: '#264c4a', trim: '#ecbe72', hat: 'brim', hatColor: '#e9b866', neckwear: 'none' } },
    { name: 'My clothes', uniform: {} },
  ],
  achievements: {
    cast_off: { title: 'Fair wind', description: 'Take the helm for the first time' },
    landfall: { title: 'Landfall', description: 'Step ashore on another island' },
    salvage: { title: 'Beachcomber', description: 'Recover supplies from a drifting raft' },
    angler: { title: 'A good catch', description: 'Land a fish' },
    relight: { title: 'Sunkeeper', description: 'Restore an island beacon' },
    finish: { title: 'All lights home', description: 'Help the crew restore every beacon', reward: 'sundial' },
    outfitted: { title: 'Shipwright', description: 'Fit a racing keel to your boat' },
  },
  cosmetics: {
    sundial: {
      name: 'Sun compass', slot: 'back', how: 'Complete a voyage in Sunwake Isles',
      model: sunCompass(),
    },
  },
});
