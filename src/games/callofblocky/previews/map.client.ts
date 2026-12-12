import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds } from '@platform/client/kits';
import { scenery } from '../client/scenery';
import { shared } from './map.shared';

/** Jackrabbit Lane to fly round: an empty hand, and its swing. */
export default defineClient(shared, { scenery, kits: [...sounds.standard(), ...firstPerson.standard(), figures.humanoid()] });
