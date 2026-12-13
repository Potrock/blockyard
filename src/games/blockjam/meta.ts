import { defineMeta, teamPortrait, type Uniform } from '@platform';
import cover from './cover.webp?url';

export const KITS = {
  blaze: { id: 'blaze', city: 'Blocktown', name: 'Blaze', abbr: 'BLZ', color: '#ff6b1a', trim: '#ffffff', shorts: '#ff6b1a', shoes: '#f5f5f5', },
  cubes: { id: 'cubes', city: 'Cobalt City', name: 'Cubes', abbr: 'CCC', color: '#2f6fe0', trim: '#ffd23f', shorts: '#1d4fb8', shoes: '#1c1c22', },
  rockets: { id: 'rockets', city: 'Redstone', name: 'Rockets', abbr: 'RSR', color: '#e0303a', trim: '#1c1c22', shorts: '#1c1c22', shoes: '#e0303a', },
  gators: { id: 'gators', city: 'Swamp Lake', name: 'Gators', abbr: 'SLG', color: '#2bb673', trim: '#f2f2f2', shorts: '#1b7a4b', shoes: '#f2f2f2', },
};

/** A numbered tank, bound shorts and wrist tape in the team's colours. */
export function uniformOf(t: (typeof KITS)[keyof typeof KITS]): Uniform {
  return {
    top: 'tank', topColor: t.color, accent: t.trim, outerwear: 'jersey', jerseyNumber: '07', trim: t.shorts,
    bottom: 'shorts', bottomColor: t.shorts, shoes: 'sneakers', shoeColor: t.shoes,
    gloves: 'wraps', gloveColor: t.trim,
  };
}

export default defineMeta({
  id: 'blockjam',
  title: 'Block Jam',
  wardrobe: Object.values(KITS).map((team, i) => ({ name: team.name, uniform: uniformOf(team), portrait: teamPortrait(i) })),
  tagline: 'Two on two, no fouls, big heads. Turbo to the rim, slam it home, catch fire.',
  tags: ['Basketball', 'Sports', '2v2'],
  accent: '#ff6b1a',
  cover,
  controls: [
    ['WASD', 'run (up and down the screen)'],
    ['Shift', 'turbo'],
    ['Space / LMB', 'shoot: let go at the top of the jump · jump to block'],
    ['Shift + Space', 'dunk, near the basket'],
    ['E / RMB', 'pass · steal'],
    ['Shift + E', 'shove'],
    ['V', 'change view'],
    ['M', 'teams · bots'],
  ],
  // Controllers: A shoots, X passes and steals, the right trigger and bumper are turbo.
  gamepad: {
    A: ['Space', 'shoot · jump'],
    RT: ['ShiftLeft', 'turbo'],
    RB: ['ShiftLeft', 'turbo'],
    X: ['KeyE', 'pass · steal'],
    LT: ['KeyE', 'pass · steal'],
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
  // Touch: the big button shoots, the one beside it is turbo, pass and steal by them.
  touch: { RT: ['Space', 'shoot'], LT: ['ShiftLeft', 'turbo'], A: null, X: ['KeyE', 'pass · steal'], Y: ['KeyM', 'teams'], RB: null, LB: ['KeyV', 'view'], Back: null },
  instances: true,
  achievements: {
    first_bucket: { title: 'Bucket', description: 'Score your first basket' },
    downtown: { title: 'From Downtown', description: 'Hit a three' },
    jam_session: { title: 'Jam Session', description: 'Throw down a dunk' },
    rejected: { title: 'Rejected', description: 'Block a shot or a dunk' },
    pickpocket: { title: 'Pickpocket', description: 'Steal the ball' },
    alley_oop: { title: 'Lob City', description: 'Finish an alley-oop' },
    on_fire: { title: "He's On Fire", description: 'Score three in a row and catch fire', reward: 'flame_kicks' },
    winner: { title: 'Ballgame', description: 'Win a game' },
    blowout: { title: 'Blowout', description: 'Win a game by 15 or more', hidden: true },
  },
  cosmetics: {
    flame_kicks: { name: 'Flame Kicks', slot: 'title', text: 'On Fire', how: 'Catch fire in Block Jam' },
  },
});
