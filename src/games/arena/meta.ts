import { defineMeta, PixelModel, type CosmeticModel, type Uniform } from '@platform';
import cover from './cover.webp?url';

const GOLD = '#e8b923';
const BRONZE = '#b0772c';
const BRONZE_DARK = '#7d5220';

/** The same layers appear over the pit tunic in the locker and on the arena floor. */
export const ARMOUR_LOOKS = {
  leather_armor: { outerwear: 'vest', topColor: '#854331', gloves: 'leather', gloveColor: '#472739' },
  mail_armor: { outerwear: 'vest', topColor: '#4b6382', gloves: 'padded', gloveColor: '#28354c' },
  plate_armor: { outerwear: 'plated', topColor: BRONZE, gloves: 'padded', gloveColor: '#502f38', trim: '#ffe39c' },
} satisfies Record<string, Uniform>;

/** A bronze helm (galea): a shell over the crown, a brow band, cheek and neck guards. */
const helm = (): CosmeticModel['boxes'] => [
  { from: [-4.6, -2.4, -4.6], to: [4.6, 0.9, 4.6], color: BRONZE },
  { from: [-3.6, 0.9, -3.6], to: [3.6, 1.6, 3.6], color: BRONZE },
  { from: [-4.9, -2.8, 4.1], to: [4.9, -1.9, 4.9], color: BRONZE_DARK },
  { from: [-4.9, -6.2, 0.6], to: [-4.4, -2.4, 4.4], color: BRONZE },
  { from: [4.4, -6.2, 0.6], to: [4.9, -2.4, 4.4], color: BRONZE },
  { from: [-4.6, -4.6, -4.9], to: [4.6, -2.4, -4.4], color: BRONZE_DARK },
];

/** A laurel wreath round the head: a band, and leaves fanning back from the brow. */
const laurel = (leaf: string, band: string, glow = false): CosmeticModel['boxes'] => [
  { from: [-4.8, -1.8, -3.8], to: [-4.3, -0.8, 3.6], color: band },
  { from: [4.3, -1.8, -3.8], to: [4.8, -0.8, 3.6], color: band },
  { from: [-3.8, -1.8, -4.8], to: [3.8, -0.8, -4.3], color: band },
  ...[-1, 1].flatMap((s): CosmeticModel['boxes'] =>
    [3, 1, -1, -3].map((z, i) => ({ from: [s < 0 ? -5.6 : 4.6, -1.2 + i * 0.35, z - 0.9], to: [s < 0 ? -4.6 : 5.6, 0.2 + i * 0.35, z + 0.9], color: leaf, glow })),
  ),
  { from: [-1.6, -1.4, 4.3], to: [-0.4, -0.2, 5], color: leaf, glow },
  { from: [0.4, -1.4, 4.3], to: [1.6, -0.2, 5], color: leaf, glow },
];

function phoenix() {
  const m = new PixelModel(),
    ember = { color: '#ffb338', glow: true },
    fire = { color: '#ffef8b', glow: true };
  // Five flights of overlapping feathers. Each pair of numbers gives the lower
  // and upper contour of a feather as it sweeps outwards from the shoulder.
  const plume = (start: number, z: number, edges: number[][], lower: string, body: string, edge: string) => {
    edges.forEach(([low, high], i) => {
      const x = start + i * 5,
        d = z + Math.floor(i * 0.55);
      const h = high - low;
      const tip = i === edges.length - 1;
      m.pair(x, low, d, 5, h, 4, tip ? ember : lower, 1);
      if (h > 4) m.pair(x, low + 3, d + 3, 5, h - 3, 2, i >= edges.length - 2 ? ember : body, 1);
      if (i > 0) m.pair(x, high - 2, d + 4, 5, 3, 2, tip ? fire : edge, 1);
    });
  };
  plume(
    3,
    1,
    [
      [-18, 0],
      [-24, 0],
      [-28, -4],
      [-30, -6],
      [-31, -15],
      [-32, -24],
    ],
    '#8d2149',
    '#c52e40',
    '#ff7840',
  );
  plume(
    5,
    3,
    [
      [-14, 2],
      [-17, 4],
      [-20, 4],
      [-22, 1],
      [-23, -1],
      [-23, -6],
      [-23, -11],
      [-22, -17],
    ],
    '#a42745',
    '#e9432d',
    '#ff8f38',
  );
  plume(
    6,
    6,
    [
      [-11, 5],
      [-12, 8],
      [-13, 9],
      [-14, 9],
      [-15, 7],
      [-15, 6],
      [-14, 5],
      [-13, 2],
      [-11, 0],
      [-8, -5],
    ],
    '#b6293a',
    '#f75725',
    '#ffc747',
  );
  plume(
    5,
    9,
    [
      [-10, 4],
      [-9, 9],
      [-8, 12],
      [-6, 14],
      [-4, 15],
      [-3, 16],
      [-1, 17],
      [1, 18],
      [3, 20],
      [7, 22],
      [12, 25],
      [20, 28],
    ],
    '#dc3a26',
    '#ff8027',
    '#ffda58',
  );
  plume(
    3,
    14,
    [
      [-12, 0],
      [-11, 3],
      [-8, 5],
      [-5, 5],
      [-2, 5],
      [2, 7],
    ],
    '#d2372e',
    '#ff972b',
    '#ffe675',
  );
  return m
    .box(-6, -16, -1, 12, 13, 15, '#753146', 3)
    .box(-5, -14, 11, 10, 9, 8, '#ff8c24', 3)
    .box(-4, -13, 15, 8, 7, 5, ember, 2)
    .box(-2, -11, 18, 4, 4, 3, fire, 1)
    .pair(12, -3, 19, 2, 2, 2, fire)
    .pair(19, 1, 20, 2, 2, 2, fire)
    .build();
}

function cape() {
  const m = new PixelModel(),
    trim = '#ffae43',
    shadow = '#5a1935';
  // The cloth widens slightly below the belt and sweeps back from the knees.
  for (let j = 0; j < 5; j++) {
    const x = j * 4,
      hem = -72 + [12, 5, 0, 2, 6][j],
      z = 2 * (j % 2);
    const shade = ['#a91839', '#d82a42', '#a01836', '#ce183a', '#8e1835'][j];
    m.pair(x, -24, z, 4, 23, 5, shade, 1)
      .pair(x, -47, z + 2, 4, 24, 5, shade)
      .pair(x, hem, z + 5, 4, -hem - 46, 5, shade)
      .pair(x, hem + 3, z + 9, 4, 2, 2, trim)
      .pair(x, hem, z + 8, 4, 2, 2, shadow);
    if (j % 2) m.pair(x, -20, z + 4, 1, 16, 2, '#fd4952').pair(x, hem + 7, z + 9, 1, 6, 2, '#ff4349');
  }
  m.pair(19, -34, 2, 2, 27, 4, shadow)
    .pair(18, -34, 5, 2, 27, 2, trim)
    .pair(20, -52, 4, 2, 19, 4, shadow)
    .pair(19, -52, 7, 2, 19, 2, trim)
    .pair(20, -66, 6, 2, 14, 4, shadow)
    .pair(20, -64, 9, 2, 13, 2, trim)
    .pair(0, -60, 6, 1, 12, 5, shadow)
    .pair(4, -67, 7, 1, 8, 5, shadow)
    .box(-19, -7, -1, 38, 7, 8, '#682037', 2)
    .box(-18, -4, -1, 36, 5, 8, trim, 2)
    .pair(12, -7, 6, 5, 6, 2, '#ffe389', 1)
    .box(-4, -9, 5, 8, 9, 4, '#882644', 2)
    .box(-3, -8, 8, 6, 7, 2, '#f69039', 2)
    .box(-2, -7, 9, 4, 5, 2, '#ffef9d', 1);
  // A phoenix in three colours of gold thread.
  return m
    .stamp(
      -16,
      -39,
      5,
      [
        's..............s',
        'sg............gs',
        '.gg....ggg...gg.',
        '.agg..agg...gga.',
        '..agggaggagggg..',
        '.saagggwwgggaas.',
        '...saagwwgaas...',
        '......aggg......',
        '.....ggggag.....',
        '....ga.gg.ag....',
        '....s..ga..s....',
        '.......aa.......',
        '.......s........',
      ],
      { g: '#ffcd5a', s: '#fb8527', a: '#ffab38', w: '#fff1a3' },
      5,
      2,
    )
    .build();
}

/**
 * Arena: twenty waves of monsters and four bosses in an arena, then the endless waves; gold, a
 * shop, a mystery chest, classes, blessings, a crowd to win over.
 */
export default defineMeta({
  id: 'arena',
  title: 'Arena',
  uniform: {
    top: 'tunic', topColor: '#472d54', accent: '#d84435', trim: GOLD, neckwear: 'bandana',
    bottom: 'trousers', bottomColor: '#312639', shoes: 'boots', shoeColor: '#4e2a2a',
    gloves: 'fingerless', gloveColor: '#533537',
  },
  wardrobe: [
    { name: 'Pit tunic', uniform: {} },
    { name: 'Leather', uniform: ARMOUR_LOOKS.leather_armor },
    { name: 'Mail', uniform: ARMOUR_LOOKS.mail_armor },
    { name: 'Bronze plate', uniform: ARMOUR_LOOKS.plate_armor },
  ],
  tagline: 'Twenty waves, four bosses and a crowd to win over',
  tags: ['Survival', 'Co-op', 'Waves'],
  accent: '#ff8a4c',
  cover,
  instances: true,
  controls: [
    ['LMB', 'attack · hold to draw a bow or charge a hammer'],
    ['RMB', 'block · throw · aim (by weapon)'],
    ['R', 'drink a potion'],
    ['Q', 'dodge roll'],
    ['G', 'throw a bomb'],
    ['E', 'shop · mystery chest · hold to revive'],
    ['B', 'choose your blessing'],
    ['N', 'ready for the next wave'],
    ['X', 'drop the item in hand'],
    ['1-9', 'weapons'],
  ],
  gamepad: { LB: ['KeyQ', 'dodge roll'], RB: ['KeyG', 'throw a bomb'], Up: ['KeyE', 'use · revive'], Down: ['KeyX', 'drop'], Y: ['KeyB', 'blessing'], R3: ['KeyN', 'ready'] },
  achievements: {
    first_blood: { title: 'First Blood', description: 'Slay your first monster in the arena' },
    first_wave: { title: 'Warmed Up', description: 'Clear the first wave' },
    untouched: { title: 'Untouched', description: 'Clear a wave without taking any damage' },
    master_of_arms: { title: 'Master of Arms', description: 'In one fight, slay monsters with four kinds of weapon: blades, axes and hammers, polearms, bows, spells' },
    colossus_slain: { title: 'Bonebreaker', description: 'Bring down the Bone Colossus' },
    warden_slain: { title: 'Jailbreak', description: 'Defeat the Warden', reward: 'warden_crown' },
    broodmother_slain: { title: 'Exterminator', description: 'Slay the Broodmother' },
    lich_slain: { title: 'Kingslayer', description: 'Destroy the Lich King' },
    matador: { title: 'Matador', description: "Bait the Bone Colossus's charge into a wall" },
    shell_shock: { title: 'Shell Shock', description: 'Stagger a boss with a bomb' },
    champion: { title: 'Champion', description: 'Survive all twenty waves and win the arena', reward: 'champions_laurel' },
    unbroken: { title: 'Unbroken', description: 'Win the arena from the first wave without once going down', reward: 'unbroken' },
    abyss: { title: 'Into the Abyss', description: 'Reach endless wave 25' },
    legend: { title: 'Legend of the Arena', description: 'Reach wave 30', reward: 'legend' },
    class_act: { title: 'Class Act', description: 'Win the arena with every class' },
    crowd_favourite: { title: "The Crowd's Favourite", description: "Win the Crowd's Favour", reward: 'crowd_favourite' },
    rampage: { title: 'Rampage', description: 'Slay five monsters in quick succession' },
    kaboom: { title: 'Kaboom', description: 'Slay four monsters with a single blast' },
    clutch: { title: 'Clutch', description: 'Slay a monster with a heart of health or less left' },
    last_stand: { title: 'Last One Standing', description: 'Win a wave alone, with the rest of your party down' },
    guardian_angel: { title: 'Guardian Angel', description: 'Revive five fallen friends in one fight' },
    phoenix: { title: 'From the Ashes', description: 'Rise again with a Phoenix Feather' },
    pickpocket: { title: 'Pickpocket', description: 'Catch a Treasure Goblin before it gets away' },
    big_spender: { title: 'Big Spender', description: 'Spend 1,000 gold in one fight' },
    midas: { title: 'Midas', description: 'Hold 1,000 gold at once' },
    high_roller: { title: 'High Roller', description: 'Roll a legendary weapon from the mystery chest' },
    veteran: { title: 'Arena Veteran', description: 'Slay 250 monsters in the arena, all time' },
    slayer: { title: 'Slayer', description: 'Slay 2,500 monsters in the arena, all time' },
    rising_star: { title: 'Rising Star', description: 'Reach level 10' },
    arena_legend: { title: 'Living Legend', description: 'Reach level 30', reward: 'emperors_laurels' },
    slam_dodge: { title: 'Light on Your Feet', description: "Jump over the Warden's ground slam", hidden: true },
    splinters: { title: 'Splinters', description: 'Deal the Warden its final blow with the wooden sword', hidden: true },
    bad_luck: { title: 'Bad Luck', description: 'Watch the mystery chest fly away with your roll', hidden: true },
  },
  cosmetics: {
    warden_crown: {
      name: 'The Warden’s Crown',
      slot: 'hat',
      how: 'Defeat the Warden',
      model: {
        boxes: [
          { from: [-4.5, -1, 4.1], to: [4.5, 2, 4.5], color: GOLD },
          { from: [-4.5, -1, -4.5], to: [4.5, 2, -4.1], color: GOLD },
          { from: [-4.5, -1, -4.1], to: [-4.1, 2, 4.1], color: GOLD },
          { from: [4.1, -1, -4.1], to: [4.5, 2, 4.1], color: GOLD },
          { from: [-4.5, 2, 4.1], to: [-2.9, 3.6, 4.5], color: GOLD },
          { from: [-0.8, 2, 4.1], to: [0.8, 4.2, 4.5], color: GOLD },
          { from: [2.9, 2, 4.1], to: [4.5, 3.6, 4.5], color: GOLD },
          { from: [-4.5, 2, -4.5], to: [-2.9, 3.6, -4.1], color: GOLD },
          { from: [2.9, 2, -4.5], to: [4.5, 3.6, -4.1], color: GOLD },
          { from: [-0.6, 0, 4.5], to: [0.6, 1.2, 4.8], color: '#e0323a', glow: true },
        ],
      },
    },
    champions_laurel: { name: 'Champion’s Laurel', slot: 'hat', how: 'Win the arena', model: { boxes: laurel('#4f8a3a', '#3a6a2a') } },
    unbroken: { name: 'Unbroken', slot: 'title', text: 'Unbroken', how: 'Win from the first wave without going down' },
    legend: { name: 'Legend of the Arena', slot: 'title', text: 'Legend of the Arena', how: 'Reach wave 30' },
    crowd_favourite: { name: 'Crowd Favourite', slot: 'title', text: 'Crowd Favourite', how: "Win the Crowd's Favour" },
    bronze_helm: { name: 'Bronze Helm', slot: 'hat', how: 'Reach level 3 in the arena', model: { boxes: helm() } },
    crimson_cape: {
      name: 'Crimson Cape',
      slot: 'back',
      how: 'Reach level 6 in the arena',
      model: cape(),
    },
    pit_fighter: { name: 'Pit Fighter', slot: 'title', text: 'Pit Fighter', how: 'Reach level 10 in the arena' },
    plumed_helm: {
      name: 'Plumed Helm',
      slot: 'hat',
      how: 'Reach level 15 in the arena',
      model: {
        boxes: [
          ...helm(),
          { from: [-0.7, 1.6, -4.4], to: [0.7, 3.4, 3.6], color: '#c41e2a' },
          { from: [-0.7, 3.4, -3.6], to: [0.7, 4.6, 2.4], color: '#d8262f' },
          { from: [-0.7, 1.6, -5.6], to: [0.7, 2.8, -4.4], color: '#a8161f' },
        ],
      },
    },
    phoenix_wings: {
      name: 'Phoenix Wings',
      slot: 'back',
      how: 'Reach level 20 in the arena',
      model: phoenix(),
    },
    blood_gold: { name: 'Arena Gold', slot: 'tag', color: '#f2b134', how: 'Reach level 25 in the arena' },
    emperors_laurels: { name: 'The Emperor’s Laurels', slot: 'hat', how: 'Reach level 30 in the arena', model: { boxes: laurel('#ffd23a', GOLD, true) } },
  },
});
