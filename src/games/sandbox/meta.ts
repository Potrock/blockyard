import { defineMeta, PixelModel } from '@platform';
import cover from './cover.webp?url';

function hardHat(){
  const amber='#eb8524', yellow='#ffc632', hi='#ffe462', dark='#9f4625', straps='#4a3040';
  const m=new PixelModel()
    .box(-18,-9,-18,36,9,36,straps,5)
    .box(-19,-7,-19,38,17,38,amber,8)
    .box(-19,-5,-19,38,16,38,yellow,8)
    .box(-15,7,-15,30,5,30,yellow,5)
    // Rolled rim, vents, raised ribs and taped reflectors.
    .box(-21,-8,-21,42,2,46,dark,6)
    .box(-22,-7,-22,44,2,48,amber,6)
    .box(-22,-6,-22,44,2,48,hi,6)
    .box(-20,-5,-20,40,3,42,amber,5)
    .box(-20,-4,-20,40,3,42,yellow,5)
    .box(-4,1,-20,8,13,40,amber,4)
    .box(-3,3,-20,6,12,40,hi,4)
    .pair(9,6,-16,3,7,32,hi,3)
    .pair(18,-2,-14,2,6,28,amber,1)
    .pair(19,0,3,2,3,10,'#fff9cc',1)
    .box(-13,-2,-21,26,3,2,'#fff9cc')
    .box(-7,-9,-21,14,5,3,straps,1)
    .box(-4,-9,-22,8,4,2,'#6a5360',1);
  for (const z of [-12,-8,-4]) m.pair(19,0,z,2,3,2,dark);
  return m.box(-7,-3,18,14,12,4,amber,3)
    .box(-6,-3,20,12,11,3,straps,3)
    .stamp(-4,-1,23,['...ww...','.wwwwww.','wwwwwwww','ywwwwwwt','yyyytttt','yyyytttt','.yyyttt.','...yt...'],{w:'#ffffff',y:hi,t:amber})
    .build()
}

/** Creative building in an endless procedural world: the platform with no rules on top. */
export default defineMeta({
  id: 'sandbox',
  title: 'Sandbox',
  tagline: 'Build anything in an endless world',
  tags: ['Creative', 'Building', 'Open world'],
  accent: '#7fd46b',
  cover,
  // The jacket has its own turned cuffs so a builder can keep their locker gloves or work bare-handed.
  uniform: {
    top: 'jacket', topColor: '#217478', accent: '#ffc654', trim: '#ffe197', emblem: 'cube',
    bottom: 'jeans', bottomColor: '#354766', shoes: 'boots', shoeColor: '#784332',
  },
  controls: [
    ['Space ×2', 'fly'],
    ['LMB', 'break'],
    ['RMB', 'place'],
    ['E', 'blocks'],
    ['MMB', 'pick the block you look at'],
  ],
  // Touch: the block picker at hand.
  touch: { X: ['KeyE', 'blocks'], Up: null },
  achievements: {
    first_block: { title: 'Groundbreaker', description: 'Place your first block' },
    picker: { title: 'Fresh from the Picker', description: 'Place one of Sandbox’s own blocks: a crate, marble, a paper lantern… (E opens the picker)' },
    flight: { title: 'Take Flight', description: 'Fly 30 blocks above the ground (double-tap Space)' },
    sky_high: { title: 'Cloud Builder', description: 'Place a block high in the sky (height 200 or more)', reward: 'cloud_builder' },
    master_builder: { title: 'Master Builder', description: 'Place 1,000 blocks', reward: 'hard_hat' },
    wanderer: { title: 'Far and Away', description: 'Travel 1,000 blocks from the spawn', hidden: true },
  },
  cosmetics: {
    hard_hat: {
      name: 'Hard Hat',
      slot: 'hat',
      how: 'Place 1,000 blocks',
      model: hardHat(),
    },
    cloud_builder: { name: 'Cloud Builder', slot: 'title', text: 'Cloud Builder', how: 'Place a block high in the sky' },
  },
});
