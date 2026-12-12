import type { ClassId } from '../classes';
import type { HeroId } from '../heroes/defs';
import type { Team } from '../teams';
import trooper from '../art/rebel_trooper.webp?url';
import heavy from '../art/rebel_heavy.webp?url';
import specialist from '../art/rebel_specialist.webp?url';
import imperial from '../art/imp_trooper.webp?url';
import gunner from '../art/imp_heavy.webp?url';
import scout from '../art/imp_specialist.webp?url';
import luke from '../art/luke.webp?url';
import ben from '../art/ben.webp?url';
import chewie from '../art/chewie.webp?url';
import vader from '../art/vader.webp?url';
import emperor from '../art/emperor.webp?url';
import boba from '../art/boba.webp?url';
import spaceport from '../art/spaceport.webp?url';
import frostline from '../art/frostline.webp?url';
import verdant from '../art/verdant.webp?url';

const classes = [
  { trooper, heavy, specialist },
  { trooper: imperial, heavy: gunner, specialist: scout },
];
const heroes = { luke, ben, chewie, vader, emperor, boba };

export function portrait(team: Team, role: ClassId | HeroId) {
  return role in heroes ? heroes[role as HeroId] : classes[team][role as ClassId];
}

export const scenes: Record<string, string> = { spaceport, frostline, verdant };

/** Podium data only identifies the role. Resolve its asset locally, like the deployment cards. */
export const resultsArt = [...classes.flatMap((roster, i) => Object.entries(roster).map(([name, url]) => [i + '-' + name, url])), ...Object.entries(heroes)]
  .map(([id, url]) => '.gw-end .es-art-' + id + '{background-image:url("' + url + '")}')
  .join('\n');
