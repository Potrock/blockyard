import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds } from '@platform/client/kits';
import { defineSounds } from './client/sounds';
import { scenery } from './client/scenery';
import { shared } from './shared';

/** The client draws the other runners and the detailed scenery over the shared course. */
export default defineClient(shared, {
  kits: [...sounds.standard(), ...firstPerson.standard({ hands: 'both' }), figures.humanoid(), scenery()],
  setup(client) {
    defineSounds(client);
  },
});
