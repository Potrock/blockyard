import { defineMeta, PixelModel, teamPortrait, type Uniform } from '@platform';
import cover from './cover.webp?url';

export const KITS = {
  yetis: { id: 'yetis', city: 'Iceberg Bay', name: 'Yetis', abbr: 'IBY', color: '#3fa9f5', trim: '#ffffff', pants: '#1d3f73', helmet: '#1d3f73', },
  blades: { id: 'blades', city: 'Blocktown', name: 'Blades', abbr: 'BTB', color: '#ff7a1a', trim: '#16181f', pants: '#16181f', helmet: '#16181f', },
  rhinos: { id: 'rhinos', city: 'Redstone', name: 'Rhinos', abbr: 'RSR', color: '#d8262e', trim: '#f2f2f2', pants: '#2a2c33', helmet: '#d8262e', },
  jacks: { id: 'jacks', city: 'Pinewood', name: 'Lumberjacks', abbr: 'PWL', color: '#1f8a4c', trim: '#ffd23f', pants: '#123d26', helmet: '#123d26', },
};

/** A team's kit, over a player's own look: the sweater, the breezers, the skates, and their hair cut close under the helmet. */
export function uniformOf(t: (typeof KITS)[keyof typeof KITS]): Uniform {
  return {
    top: 'sweater', topColor: t.color, accent: t.trim, outerwear: 'jersey', jerseyNumber: '07', trim: t.pants,
    emblem: t.id === 'yetis' ? 'wings' : t.id === 'blades' ? 'compass' : t.id === 'rhinos' ? 'cube' : 'heart',
    bottom: 'shorts', bottomColor: t.pants, shoes: 'boots', shoeColor: '#15161b',
    hat: 'hockey', hatColor: t.helmet, hatHair: true, gloves: 'padded', gloveColor: t.pants,
  };
}

function hockeyBucket() {
  const blue = '#214f98',
    navy = '#132b52',
    bright = '#3071c6',
    trim = '#63ceff',
    white = '#e8f6ff';
  const m = new PixelModel()
    .box(-19, -8, -20, 38, 17, 39, navy, 7)
    .box(-19, -5, -20, 38, 16, 39, blue, 8)
    .box(-16, 2, -17, 32, 10, 34, bright, 6)
    .box(-6, 7, -18, 12, 6, 36, blue, 5)
    .box(-2, 8, -18, 4, 6, 36, trim, 4)
    .box(-19, -14, -20, 38, 11, 13, blue, 4)
    .pair(16, -21, -10, 5, 20, 14, navy, 4)
    .pair(17, -20, -9, 5, 21, 14, blue, 3)
    .pair(19, -17, -7, 4, 13, 11, bright, 3)
    .pair(21, -14, -4, 3, 7, 5, navy, 2)
    .pair(17, -6, -18, 4, 5, 32, blue, 2)
    .pair(18, -5, -13, 3, 2, 11, trim)
    .pair(18, -5, 4, 3, 2, 8, white)
    .pair(19, -9, 5, 2, 3, 5, white, 1)
    .pair(17, -10, 10, 3, 7, 7, navy, 2)
    .box(-17, -8, 12, 34, 4, 9, navy, 4)
    .box(-16, -6, 17, 32, 4, 5, white, 2)
    .box(-11, -4, 19, 22, 3, 3, bright, 1)
    .pair(5, 1, 18, 6, 2, 2, navy, 1)
    .pair(5, 5, 17, 5, 2, 2, navy, 1)
    .pair(6, 7, -13, 3, 6, 10, navy, 1)
    .pair(6, 7, 2, 3, 6, 9, navy, 1);
  for (const z of [-10, -5, 0, 5]) m.pair(18, 0, z, 2, 3, 3, navy, 1);
  return m
    .box(-5, -7, 21, 10, 7, 2, blue, 2)
    .stamp(-4, -6, 23, ['.wwwwww.', '.wwwwww.', '....tt..', '...tt...', '..tt....', '..tt....'], { t: trim, w: white })
    .box(-15, -11, -21, 30, 3, 2, trim, 1)
    .build();
}

export default defineMeta({
  id: 'blockice',
  title: 'Block Ice',
  cosmeticSlots: ['back', 'title', 'tag'],
  wardrobe: Object.values(KITS).map((team, i) => ({ name: team.name, uniform: uniformOf(team), portrait: teamPortrait(i) })),
  tagline: 'Two on two on ice, big heads, bigger hits. Turbo up the wing, rattle the glass, light the lamp.',
  tags: ['Hockey', 'Sports', '2v2'],
  accent: '#3fa9f5',
  cover,
  controls: [
    ['WASD', 'skate (up and down the screen)'],
    ['Shift', 'turbo'],
    ['Space / LMB', 'shoot: tap for a wrister, hold for a slapper · hold as a pass comes for a one-timer'],
    ['E / RMB', 'pass · poke check'],
    ['Shift + E', 'body check'],
    ['V', 'change view'],
    ['M', 'teams · bots'],
  ],
  // Controllers: A shoots, X passes and pokes, the right trigger and bumper are turbo.
  gamepad: {
    A: ['Space', 'shoot'],
    RT: ['ShiftLeft', 'turbo'],
    RB: ['ShiftLeft', 'turbo'],
    X: ['KeyE', 'pass · poke'],
    LT: ['KeyE', 'pass · poke'],
    B: null,
    Y: ['KeyM', 'teams'],
    LB: ['KeyV', 'view'],
    L3: null,
    R3: null,
    Up: null,
    Down: null,
    Left: null,
    Right: null,
    Back: ['Tab', 'box score'],
  },
  // Touch: the big button shoots, the one beside it is turbo, pass and poke by them.
  touch: { RT: ['Space', 'shoot'], LT: ['ShiftLeft', 'turbo'], A: null, X: ['KeyE', 'pass · poke'], Y: ['KeyM', 'teams'], RB: null, LB: ['KeyV', 'view'], Back: null },
  instances: true,
  achievements: {
    first_goal: { title: 'Lamp Lighter', description: 'Score your first goal' },
    clapper: { title: 'Clapper', description: 'Score with a full slap shot' },
    one_timer: { title: 'One-Timer', description: 'Score on a one-timer' },
    hat_trick: { title: 'Hat Trick', description: 'Score three goals in one game', reward: 'bucket' },
    lights_out: { title: 'Lights Out', description: 'Check someone into the boards' },
    poke_check: { title: 'Poke Check', description: 'Strip someone of the puck' },
    on_fire: { title: "He's On Fire", description: 'Score three in a row and catch fire' },
    final_horn: { title: 'Final Horn', description: 'Win a game' },
    shutout: { title: 'Shutout', description: 'Win without letting one in', hidden: true },
  },
  cosmetics: {
    bucket: {
      name: 'Hockey Bucket',
      slot: 'hat',
      how: 'Score a hat trick in Block Ice',
      model: hockeyBucket(),
    },
  },
});
