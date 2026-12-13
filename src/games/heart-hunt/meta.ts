import { defineMeta, PixelModel } from '@platform';
import cover from './cover.webp?url';

function heartBoppers(){
  const m=new PixelModel(), jam='#b1275b', pink='#fb4774', hi='#ff92a6', glow={color:'#ffcad2',glow:true}, silver='#d2dcef';
  m.box(-19,0,-3,38,4,7,jam,2)
    .box(-18,2,-3,36,4,7,pink,2)
    .pair(17,-14,-3,4,17,7,jam,2)
    .pair(19,-13,-3,3,15,7,pink,1)
    .pair(17,-18,-6,6,10,12,jam,4)
    .pair(20,-17,-5,5,9,10,pink,4)
    .pair(22,-15,-3,4,5,6,glow,2)
    .pair(8,4,-1,4,5,4,hi,1)
    .pair(9,7,0,2,5,2,silver)
    .pair(10,11,0,2,4,2,silver)
    .pair(11,14,0,2,3,2,silver)
    .pair(9,9,-1,4,2,4,'#ffcb68',1);
  const heart=['..aa...aa..','.ahha.ahha.','ahwwhahhhha','ahwpppppppa','ahppppppppa','.apppppppa.','..apppppa..','...apppa...','....apa....','.....a.....'];
  for(const x of [-23,1]){
    m.stamp(x,15,-3,heart,{a:jam,h:pink,w:hi,p:jam},6,2)
      .stamp(x,15,3,heart,{a:jam,h:hi,w:glow,p:pink},2,2)
  }
  return m.build()
}

/** Tutorial game from docs/PLATFORM.md: find ten glowing hearts scattered around a pedestal. */
export default defineMeta({
  id: 'heart-hunt',
  title: 'Heart Hunt',
  tagline: 'A gentle hunt for ten hidden hearts',
  tags: ['Scavenger hunt', 'Exploration', 'Casual'],
  accent: '#ff5a7a',
  cover,
  uniform: {
    top: 'jacket',
    emblem: 'heart',
    topColor: '#c53962',
    accent: '#fff5c9',
    trim: '#ffb44c',
    gloves: 'fingerless',
    gloveColor: '#553454',
  },
  controls: [['Walk', 'into hearts to collect']],
  achievements: {
    first_heart: { title: 'Sweetheart', description: 'Find your first heart' },
    all_hearts: { title: 'Heart of Gold', description: 'Find all ten hearts', reward: 'heart_boppers' },
    speedy: { title: 'Cupid', description: 'Find all ten in under two minutes', hidden: true, reward: 'cupid' },
  },
  cosmetics: {
    heart_boppers: {
      name: 'Heart Boppers',
      slot: 'hat',
      hair: 'keep',
      how: 'Find all ten hearts',
      model: heartBoppers(),
    },
    cupid: { name: 'Cupid', slot: 'title', text: 'Cupid', how: 'Find all ten in under two minutes' },
  },
});
