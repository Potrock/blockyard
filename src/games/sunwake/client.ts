import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds, voyageHud } from '@platform/client/kits';
import { islands } from './client/scenery';
import { shared, plan } from './shared';

export default defineClient(shared, {
  kits: [...sounds.standard(), ...firstPerson.standard({ hands: 'both' }), figures.humanoid(), islands(), voyageHud(plan)],
});
