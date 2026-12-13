import { defineMeta, PixelModel, type Uniform } from '@platform';
import cover from './cover.webp?url';

/** Plain leather in the lobby. The team dye runs through the tunic, cuffs and stitched crest. */
const lobby: Uniform = { gloves: 'fingerless', gloveColor: '#573639', trim: '#ffca65' };

function kit(topColor: string, gloveColor: string, accent = '#f4efe2'): Uniform {
  return {
    ...lobby, top: 'tunic', topColor, accent, emblem: 'cube', gloveColor,
    bottom: 'trousers', bottomColor: '#353044', shoes: 'boots', shoeColor: '#503431',
  };
}

export const UNIFORMS = {
  red: kit('#c23a30', '#66253a'),
  blue: kit('#2f5fb8', '#253762'),
  green: kit('#3c9a44', '#1c5144'),
  yellow: kit('#e3b12a', '#70402b', '#3a2a1c'),
};

function nightcap(){
  const plum='#8b2344', red='#cc354d', coral='#f45556', milk='#fff6df', shade='#f5bcc1', gold='#ffdc66';
  const m=new PixelModel()
    .box(-18,-7,-18,36,13,36,plum,6)
    .box(-18,-5,-18,36,14,36,red,7)
    .box(-16,4,-16,33,9,32,coral,6)
    .box(-13,8,-15,30,9,29,red,6)
    .box(-9,11,-13,28,10,25,coral,5)
    .box(-4,14,-11,26,10,20,red,5)
    .box(5,16,-8,19,8,15,coral,4)
    .box(13,14,-6,14,8,12,red,3)
    .box(19,10,-4,10,8,9,plum,3)
    .box(20,10,-3,10,8,9,red,3)
    .box(22,7,-2,7,5,7,gold,2)
    .box(20,-2,-4,12,12,12,shade,5)
    .box(20,-1,-3,12,11,12,milk,5)
    .box(23,1,-4,10,7,14,'#fffdf2',4)
    .box(-20,-10,-20,40,7,40,shade,4)
    .box(-20,-9,-20,40,7,40,milk,4)
    .box(-19,-3,-19,38,2,38,plum,4)
    .box(-18,-2,-18,36,2,36,gold,4)
    .stamp(-3,1,17,['..g...','..w...','ggwwgg','..wg..','..g...','..g...'],{w:milk,g:gold},2);
  for(const x of [-14,-10,-6,-2,2,6,10,14]) m.box(x,-9,19,1,6,1,'#ffdfce');
  for(const [x,y,z] of [[9,1,18],[-11,3,18],[7,8,15],[-6,10,14],[16,0,3],[-18,3,-6]])
    m.box(x-1,y+1,z-1,4,1,2,milk).box(x,y,z-1,1,4,2,gold);
  return m.build()
}

/** Bed Wars: four teams on sky islands, each guarding its bed. Bridge out, break theirs; last team standing wins. */
export default defineMeta({
  id: 'bedwars',
  title: 'Bed Wars',
  uniform: lobby,
  wardrobe: Object.entries(UNIFORMS).map(([name, uniform]) => ({ name: name[0].toUpperCase() + name.slice(1) + ' team', uniform })),
  tagline: 'Guard your bed, bridge out, break theirs. Last team standing wins.',
  tags: ['Base defense', 'PvP', 'Building'],
  accent: '#ff5b5b',
  cover,
  instances: true,
  controls: [
    ['LMB', 'attack · hold to mine'],
    ['RMB', 'place block · use item'],
    ['RMB', 'talk to the shopkeeper'],
    ['M', 'lobby menu: team, map, ready'],
  ],
  // Controllers: the platform's layout, with the lobby's menu on X (nothing reloads here).
  gamepad: { X: ['KeyM', 'lobby menu'] },
  achievements: {
    first_blood: { title: 'First Blood', description: 'Take down an enemy' },
    retail_therapy: { title: 'Retail Therapy', description: 'Buy something from the Item Shop' },
    rude_awakening: { title: 'Rude Awakening', description: "Break an enemy team's bed", reward: 'bed_breaker' },
    final_kill: { title: 'Lights Out', description: 'Get a final kill: take down an enemy whose bed is gone' },
    into_the_void: { title: 'Into the Void', description: 'Knock an enemy off the islands into the void' },
    first_win: { title: 'Last Team Standing', description: 'Win a match' },
    sweet_dreams: { title: 'Sweet Dreams', description: 'Win a match with your own bed still standing', reward: 'nightcap' },
    veteran: { title: 'Bed Wars Veteran', description: 'Win 10 matches, all time', reward: 'team_red' },
    early_riser: { title: 'Early Riser', description: 'Break a bed in the first two minutes of a match', hidden: true },
  },
  cosmetics: {
    nightcap: {
      name: 'Nightcap',
      slot: 'hat',
      how: 'Win with your bed still standing',
      model: nightcap(),
    },
    bed_breaker: { name: 'Bed Breaker', slot: 'title', text: 'Bed Breaker', how: 'Break an enemy bed' },
    team_red: { name: 'Bed Wars Red', slot: 'tag', color: '#ff6b6b', how: 'Win 10 matches' },
  },
});
