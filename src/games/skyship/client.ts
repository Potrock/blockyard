import { defineClient } from '@platform/client';
import { firstPerson, sounds } from '@platform/client/kits';
import { defineSounds } from './client/sounds';
import { flights } from './client/flights';
import { shared } from './shared';

/** Crew, wheel contact, islands and the course chart share one flight state. */
export default defineClient(shared, {
  kits: [...sounds.standard(), ...firstPerson.standard(), ...flights()],
  setup(client) {
    defineSounds(client);
  },
});
