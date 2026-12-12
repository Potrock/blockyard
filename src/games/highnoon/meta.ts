import { defineMeta, type Uniform } from '@platform';

/** The posters use the same cloth colours as the 3D outfits. */
function outfit(id: string, name: string, hat: string, shirt: string, pants: string, accent: string, trim: string, layers: Uniform) {
  const uniform: Uniform = {
    top: 'shirt', topColor: shirt, accent, bottom: 'jeans', bottomColor: pants, trim,
    hat: 'brim', hatColor: hat, gloves: 'leather', gloveColor: '#9e4823',
    shoes: 'boots', shoeColor: '#703425', ...layers,
  };
  return { id, name, uniform, look: { hat, shirt, pants } };
}

export const COWBOYS = [
  outfit('stranger', 'The Stranger', '#462636', '#df4821', '#223755', '#11b5a1', '#ffbf54', { outerwear: 'poncho', neckwear: 'bandana' }),
  outfit('sheriff', 'The Sheriff', '#c88a46', '#204066', '#454054', '#f2c354', '#ffc456', { outerwear: 'vest', gloves: 'fingerless' }),
  outfit('outlaw', 'The Outlaw', '#262031', '#343044', '#191824', '#ed3441', '#db704c', { top: 'jacket', neckwear: 'bandana', gloveColor: '#392434' }),
  outfit('gambler', 'The Gambler', '#261929', '#882034', '#302435', '#f2d5a2', '#efae54', { top: 'suit', hat: 'fedora', neckwear: 'bowtie', gloveColor: '#eed8bb' }),
  outfit('rancher', 'The Rancher', '#d8ad64', '#4e81ac', '#34465e', '#9e452b', '#f8d490', { outerwear: 'vest', neckwear: 'scarf', gloves: 'wraps', gloveColor: '#c4aa7c' }),
  outfit('bandita', 'La Bandita', '#e6d6ac', '#286056', '#593d30', '#ed5b46', '#ffc862', { outerwear: 'poncho', gloves: 'fingerless', gloveColor: '#613329' }),
];

/** High Noon: last gunslinger standing in Dry Gulch. First to three rounds takes the town. */
export default defineMeta({
  id: 'highnoon',
  title: 'High Noon',
  wardrobe: COWBOYS.map(({ name, uniform }) => ({ name, uniform })),
  tagline: 'Last gunslinger standing in Dry Gulch. First to three rounds takes the town.',
  accent: '#d9a441',
  controls: [
    ['LMB', 'fire'],
    ['RMB', 'aim'],
    ['R', 'load a round'],
    ['Q', 'dodge roll'],
    ['1 2', 'Peacemaker · Yellowboy'],
    ['Shift', 'run'],
    ['C', 'crouch'],
    ['O', 'your look'],
    ['Tab', 'scores'],
  ],
  gamepad: { LB: ['KeyQ', 'dodge roll'], Up: ['KeyO', 'your look'], Down: null },
  instances: true,
});
