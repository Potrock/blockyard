import { defineMeta, sailingControls } from '@platform';
import cover from './cover.webp?url';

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
      model: { boxes: [
        { from: [-3.8, -4, -0.3], to: [3.8, 3.6, 1.6], color: '#583739', round: 2 },
        { from: [-3.5, -3.7, 0.9], to: [3.5, 3.3, 2.2], color: '#f59f3d', round: 2 },
        { from: [-2.8, -3, 1.8], to: [2.8, 2.6, 2.4], color: '#12456a', round: 2 },
        { from: [-0.38, -2.7, 2.35], to: [0.38, 2.4, 2.72], color: '#e0fff5' },
        { from: [-2.52, -0.58, 2.35], to: [2.52, 0.18, 2.72], color: '#ffe091' },
        { from: [-1.1, -1.3, 2.42], to: [1.1, 0.9, 3.06], color: '#2de9eb', glow: true, round: 0.78 },
      ] },
    },
  },
});
