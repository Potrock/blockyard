import { defineMeta, PixelModel } from '@platform';
import cover from './cover.webp?url';

function captainHat(){
  const midnight='#142039', navy='#253358', sky='#54759f', brass='#e88d36', gold='#ffcd57', silk='#fff7df';
  return new PixelModel()
    .box(-18,-8,-18,36,16,36,midnight,6)
    .box(-19,-6,-18,38,13,37,navy,5)
    .box(-20,1,-19,40,10,39,'#c1cde1',6)
    .box(-21,3,-20,42,10,42,'#ebeef5',6)
    .box(-20,6,-19,40,8,40,silk,6)
    .box(-17,12,-16,34,3,34,'#fffdf3',5)
    .box(-19,-1,-19,38,3,39,midnight,4)
    .box(-18,-4,-19,36,2,39,brass,4)
    .box(-17,-4,18,34,2,3,gold,1)
    .pair(18,-5,-4,2,5,5,gold,2)
    .pair(12,-5,18,4,4,3,silk,2)
    // A lacquered peak with a doubled gold edge.
    .box(-17,-9,13,34,2,18,midnight,6)
    .box(-17,-8,13,34,1,18,brass,6)
    .box(-17,-7,13,34,2,18,navy,6)
    .box(-14,-5,22,28,1,7,midnight,3)
    .pair(11,-5,22,3,1,5,gold,1)
    .pair(8,-5,24,3,1,4,gold,1)
    .pair(5,-5,26,3,1,3,gold)
    .pair(4,3,20,10,3,3,brass)
    .pair(5,5,21,10,2,2,gold)
    .disc(0,5,19,7,5,navy)
    .disc(0,5,24,6,1,gold)
    .disc(0,5,25,5,1,midnight)
    .stamp(-4,1,26,['...gg...','...gg...','.gggggg.','...ww...','g..ww..g','gg.ww.gg','.gggggg.','...gg...'],{g:gold,w:silk})
    .box(-10,-4,-20,20,4,2,navy,1).pair(5,-3,-21,2,2,2,sky).build()
}

/** Skyship: crew an airship across the sky islands and light the five beacons. */
export default defineMeta({
  id: 'skyship',
  title: 'Skyship',
  tagline: 'Crew an airship across the sky islands and light the five beacons.',
  tags: ['Adventure', 'Co-op', 'Exploration'],
  accent: '#e0663a',
  cover,
  uniform: {
    top: 'jacket',
    emblem: 'compass',
    topColor: '#29446b',
    accent: '#ffbb50',
    trim: '#db9b4a',
    gloves: 'leather',
    gloveColor: '#683d34',
    neckwear: 'bandana',
    shoes: 'boots',
  },
  instances: true,
  controls: [
    ['E', 'take the helm on deck or let go'],
    ['F', 'wind lift to a nearby island or back aboard'],
    ['W / S', 'ahead / astern'],
    ['A / D', 'turn'],
    ['Space / Shift', 'climb / sink'],
    ['V', 'switch between the helm and outside view'],
    ['Wheel', 'zoom out from the helm'],
  ],
  gamepad: { X: ['KeyE', 'helm'], Y: ['KeyF', 'wind lift'], RB: ['KeyV', 'view'], Up: null, Down: null },
  touch: { X: ['KeyE', 'helm'], RB: ['KeyF', 'wind lift'], RT: ['KeyV', 'view'], Up: null, Down: null, Y: null, LT: null },
  achievements: {
    helmsman: { title: 'Captain', description: 'Take the helm of the airship', reward: 'captain' },
    first_beacon: { title: 'Firelighter', description: 'Light a beacon' },
    crew: { title: 'All Hands on Deck', description: 'Light a beacon while a crewmate steers (or steer while they light it)' },
    all_beacons: { title: 'Voyage Complete', description: 'Finish a voyage: all five beacons lit', reward: 'captain_hat' },
    swift_voyage: { title: 'Fair Winds', description: 'Finish a voyage in under six minutes' },
    cloud_nine: { title: 'Cloud Nine', description: 'Take the airship as high as she goes' },
    overboard: { title: 'Man Overboard', description: 'Fall off into the sky' },
    aground: { title: 'Mind the Rocks', description: 'Run the airship into an island', hidden: true },
  },
  cosmetics: {
    captain_hat: {
      name: 'Captain’s Hat',
      slot: 'hat',
      how: 'Light all five beacons',
      model: captainHat(),
    },
    captain: { name: 'Captain', slot: 'title', text: 'Captain', how: 'Take the helm' },
  },
});
