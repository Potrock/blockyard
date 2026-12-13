import { HeldModels } from '@platform';
import { collectible } from '@platform/art';
import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds } from '@platform/client/kits';
import { art, shared } from './shared';

const heart = HeldModels.painted(collectible('heart'));

/**
 * Each player's screen: the platform's kits it uses (the standard voices, the first-person view,
 * other players' figures), and how its one item looks here. The server says what a heart does;
 * the screen draws it as a carved ruby, and the win screen names it (`{ item }`).
 */
export default defineClient(shared, {
  scenery: [
    {
      ...art.badge('star', { frame: 'yellow_concrete', face: 'pearl', center: 'garden_lamp' }),
      scale: 0.16,
      placements: [{ x: -5.4, y: 76.3, z: -4 }, { x: 6.4, y: 78.3, z: -4 }],
    },
    {
      ...art.badge('star', { frame: 'yellow_concrete', face: 'pearl' }),
      scale: 0.09,
      placements: [{ x: -4.2, y: 81.2, z: -4 }, { x: 5.7, y: 75.7, z: -4 }],
    },
  ],
  kits: [...sounds.standard(), ...firstPerson.standard({ reward: { model: heart } }), figures.humanoid()],
  setup(client) {
    client.items.look('heart', { icon: 'heart', hold: { model: heart } });
  },
});
