import { defineMeta, type Uniform } from '@platform';
import cover from './cover.webp?url';

/** Keep the original progression IDs and team order. The player supplies the face, hair and build. */
export const OUTFITS: { id: string; name: string; uniform: Uniform }[] = [
  { id: 'hitman', name: 'The Hitman', uniform: {
    top: 'suit', topColor: '#232331', accent: '#100f17', bottom: 'trousers', bottomColor: '#1c1d29',
    shoes: 'shoes', shoeColor: '#18161d', gloves: 'leather', gloveColor: '#302733', trim: '#c6b695',
  }},
  { id: 'partner', name: 'The Partner', uniform: {
    top: 'suit', topColor: '#302d38', accent: '#ca3636', bottom: 'trousers', bottomColor: '#2a2730',
    shoes: 'shoes', shoeColor: '#321e1f', gloves: 'fingerless', gloveColor: '#382731', trim: '#d59c59',
  }},
  { id: 'bride', name: 'The Bride', uniform: {
    top: 'track', topColor: '#ffca19', accent: '#15121f', bottom: 'joggers', bottomColor: '#e8ac0a',
    shoes: 'sneakers', shoeColor: '#ffe161', gloves: 'fingerless', gloveColor: '#252331', trim: '#ffc921',
  }},
  { id: 'wife', name: 'The Wife', uniform: {
    top: 'shirt', topColor: '#fff8ea', accent: '#30272f', bottom: 'trousers', bottomColor: '#292535',
    shoes: 'flats', shoeColor: '#212032', neckwear: 'scarf', trim: '#d03943', gloves: 'leather', gloveColor: '#362634',
  }},
  { id: 'bowler', name: 'The Bowler', uniform: {
    top: 'camp', topColor: '#d33847', accent: '#ffe4b0', bottom: 'jeans', bottomColor: '#314873',
    shoes: 'sneakers', shoeColor: '#901c2f', hat: 'cap', hatColor: '#aa2137', trim: '#ffd377', gloves: 'fingerless', gloveColor: '#672533',
  }},
  { id: 'crooner', name: 'The Crooner', uniform: {
    top: 'suit', topColor: '#3967a0', accent: '#112748', bottom: 'trousers', bottomColor: '#1c3559',
    shoes: 'shoes', shoeColor: '#151727', neckwear: 'bowtie', trim: '#ffdf88', gloves: 'leather', gloveColor: '#f1ead9',
  }},
  { id: 'boxer', name: 'The Boxer', uniform: {
    top: 'jacket', topColor: '#a75b37', accent: '#f7eacc', bottom: 'jeans', bottomColor: '#365478',
    shoes: 'boots', shoeColor: '#563227', gloves: 'wraps', gloveColor: '#f6e3bf', trim: '#a52c30',
  }},
  { id: 'kahuna', name: 'The Kahuna', uniform: {
    top: 'aloha', topColor: '#099d9e', accent: '#ffe070', bottom: 'shorts', bottomColor: '#d49e6a',
    shoes: 'sneakers', shoeColor: '#e88f32', trim: '#f87250', gloves: 'fingerless', gloveColor: '#195462',
  }},
  { id: 'waitress', name: 'The Waitress', uniform: {
    top: 'apron', topColor: '#f4759e', accent: '#fffaed', bottom: 'skirt', bottomColor: '#c6426a',
    shoes: 'flats', shoeColor: '#f8e1c8', neckwear: 'bowtie', trim: '#52b6b1', gloves: 'leather', gloveColor: '#fff0df',
  }},
  { id: 'boss', name: 'The Boss', uniform: {
    top: 'suit', topColor: '#372c45', accent: '#e5ad45', bottom: 'trousers', bottomColor: '#242234',
    shoes: 'shoes', shoeColor: '#1e1724', hat: 'fedora', hatColor: '#412d44', gloves: 'leather', gloveColor: '#402834', trim: '#f8b844',
  }},
];

/**
 * Call of Blocky: six arenas from Jackrabbit Lane to Neon Pier, four modes and three saved builds.
 */
export default defineMeta({
  id: 'callofblocky',
  title: 'Call of Blocky',
  wardrobe: OUTFITS,
  tagline: 'From Jackrabbit Lane to Neon Pier. Snatch the briefcase or hold the Hot Zone with friends and bots.',
  tags: ['First-person shooter', 'PvP', 'FPS'],
  accent: '#ffac21',
  cover,
  controls: [
    ['LMB', 'fire'],
    ['RMB', 'aim'],
    ['R', 'reload'],
    ['Shift', 'sprint'],
    ['C', 'crouch · slide'],
    ['Q E', 'lean left · right (hold, or tap to stay)'],
    ['1 2 3', 'weapons'],
    ['G', 'lethal (hold to cook)'],
    ['5', 'call in a killstreak'],
    ['F', 'plant · crack the case (hold)'],
    ['L', 'loadout'],
    ['M', 'mode and map (your own game)'],
    ['V', 'vote to skip this mode and map'],
    ['Tab', 'scores'],
  ],
  // Controllers: the platform's shooter layout (RT fire, LT aim, X reload, B crouch and slide,
  // L3 sprint, LB switch weapons), with the lethal on RB (hold to cook), the loadout on the
  // D-pad's up, planting and cracking the case on its down, the mode and map on its right,
  // killstreaks on its left, and the katana on R3; Y votes to skip (LB alone switches weapons).
  gamepad: {
    R3: ['Digit3', 'katana'],
    Left: ['Digit5', 'killstreak'],
    RB: ['KeyG', 'lethal'],
    Up: 'KeyL',
    Down: ['KeyF', 'plant · crack'],
    Right: ['KeyM', 'mode and map'],
    Y: ['KeyV', 'vote to skip'],
  },
  // Touch: the katana's a hotbar slot to tap.
  touch: { R3: null },
  // Awarded by the server (`player.achieve`): server.ts, briefcase.ts, progression.ts.
  achievements: {
    made_your_bones: { title: 'Made Your Bones', description: 'Get your first kill' },
    on_the_payroll: { title: 'On the Payroll', description: 'Play a match through to the end' },
    top_billing: { title: 'Top Billing', description: 'Win a match: first in a free-for-all, or on the side that wins', reward: 'top_billing' },
    triple_feature: { title: 'Triple Feature', description: 'Three kills, each within four seconds of the last' },
    knock_knock: { title: 'Knock Knock', description: 'Kill someone with a headshot through a wall' },
    whats_in_the_case: { title: "What's in the Case?", description: 'Grab the briefcase when it turns up in a free-for-all or Team Deathmatch' },
    special_delivery: { title: 'Special Delivery', description: 'In The Briefcase, plant the case and see it go off', reward: 'briefcase' },
    death_from_above: { title: 'Death from Above', description: 'Take someone out with a Hellstorm or the Attack Chopper' },
    made_man: { title: 'Made Man', description: 'Reach level 10', reward: 'fedora' },
    sleeps_with_the_fishes: { title: 'Sleeps with the Fishes', description: 'Go overboard on Hijacked', hidden: true },
  },
  instances: true,
  cosmetics: {
    fedora: {
      name: 'Made Man’s Fedora',
      slot: 'hat',
      how: 'Reach level 10',
      model: {
        boxes: [
          { from: [-6.4, -2.2, -6.4], to: [6.4, -1.5, 6.4], color: '#1f1f22' },
          { from: [-4.3, -2.2, -4.3], to: [4.3, 3.2, 4.3], color: '#26262a' },
          { from: [-4.4, -1.6, -4.4], to: [4.4, -0.4, 4.4], color: '#8e1f1f' },
          { from: [-1.2, 2.9, -4.3], to: [1.2, 3.4, 4.3], color: '#18181b' },
        ],
      },
    },
    briefcase: {
      name: 'The Briefcase',
      slot: 'back',
      how: 'Plant the case and see it go off',
      model: {
        boxes: [
          { from: [-3, -8, 0], to: [3, -1, 1.6], color: '#b88a4a' },
          { from: [-1.2, -1, 0.4], to: [1.2, 0, 1.2], color: '#5a3a1a' },
          { from: [-2, -2.4, 1.6], to: [-1, -1.6, 1.8], color: '#e8b923' },
          { from: [1, -2.4, 1.6], to: [2, -1.6, 1.8], color: '#e8b923' },
        ],
      },
    },
    top_billing: { name: 'Top Billing', slot: 'title', text: 'Top Billing', how: 'Win a match' },
  },
});
