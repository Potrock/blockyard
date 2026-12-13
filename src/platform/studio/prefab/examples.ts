import type { Prefab } from '../../api/prefab';
import type { SceneObject } from '../../api/scene';

function prop(id: string, family: string, x = 0, z = 0, scale = 1, yaw = 0, finish = 'Orchard'): SceneObject {
  return { id, asset: family + ' Classic ' + finish, x, y: 0, z, scale, yaw, components: [] };
}

// Examples are copied only when chosen. Creators can change every part or
// start their own library with a scene selection or an imported file.
export const examples: Prefab[] = [
  {
    id: 'market',
    name: 'Lantern market',
    parts: [
      prop('stall', 'Stall', 0, -0.65, 1, 0, 'Ember'),
      {
        ...prop('seller', 'Keeper', 0.8, 1.35, 1, 20, 'Coast'),
        actor: {
          name: 'Mina',
          look: { top: 'apron', topColor: '#b64036', accent: '#ffe089', hat: 'beanie', hatColor: '#eea944', neckwear: 'scarf' },
          routine: { type: 'near', range: 4, child: { type: 'face', seconds: 2, range: 4 } },
        },
      },
      prop('lamp', 'Lamp', -2.08, -0.75, 0.94, 0, 'Harbor'),
      prop('herbs', 'Planter', -2, 0.38, 0.63, 0, 'Orchard'),
      prop('stock', 'Crate', 1.95, -0.45, 0.8, -12, 'Orchard'),
      { ...prop('parcel', 'Crate', 1.93, -0.38, 0.55, 12, 'Coast'), y: 1 },
      prop('board', 'Sign', -1.62, 1.52, 0.69, 22, 'Orchard'),
    ],
    logic: {
      nodes: [
        { id: 'arrive', type: 'talk', object: 'seller', range: 3, once: false, next: 'hello' },
        { id: 'hello', type: 'wave', object: 'seller', next: 'offer' },
        {
          id: 'offer',
          type: 'choice',
          title: 'Mina',
          text: 'Want to hear the news from the docks?',
          yes: 'Tell me!',
          no: 'Just looking',
          next: 'news',
          otherwise: 'browse',
        },
        { id: 'news', type: 'toast', text: 'A ship came in at dawn with a cargo of singing pears.' },
        { id: 'browse', type: 'toast', text: 'Take your time. The market stays open till sunset.' },
      ],
    },
  },
  {
    id: 'tide-gate',
    name: 'Tide gate',
    parts: [
      { ...prop('gate', 'Gate', 0, -1, 1, 0, 'Harbor'), components: [{ type: 'Latch', value: 1 }] },
      prop('west', 'Lamp', -2.25, -1, 0.8, 0, 'Midnight'),
      prop('east', 'Lamp', 2.25, -1, 0.8, 0, 'Midnight'),
      {
        ...prop('key', 'Crystal', 0, 1.7, 0.53, 0, 'Coast'),
        y: 0.35,
        components: [
          { type: 'Spin', value: 48 },
          { type: 'Pickup', value: 9 },
        ],
      },
    ],
    logic: {
      nodes: [
        { id: 'claim', type: 'collect', object: 'key', next: 'raise' },
        { id: 'raise', type: 'open', channel: 1, seconds: 8, next: 'clue' },
        { id: 'clue', type: 'toast', text: 'The tide gate is open for 8 seconds.' },
      ],
    },
  },
  {
    id: 'lookout',
    name: 'Hilltop rest',
    parts: [
      prop('seat', 'Bench', 0, 0.3, 0.94, -8),
      prop('tree', 'Oak', -1.45, -0.74, 1.78, 0, 'Garden'),
      prop('light', 'Lamp', 1.66, -0.45, 0.73, 0, 'Midnight'),
      prop('flower', 'Planter', 1.94, 0.61, 0.5, 12, 'Coast'),
      prop('cap', 'Mushroom', -2.13, 0.16, 0.53, -14, 'Ember'),
    ],
  },
  { id: 'group', name: 'New prefab', parts: [prop('crate', 'Crate')] },
];
