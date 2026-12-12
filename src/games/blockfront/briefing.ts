import type { ClassId } from './classes';
import type { HeroId } from './heroes/defs';
import type { ModeId } from './modes';
import type { Team } from './teams';

/** The menu's server actions remain normal MenuEntries. Only presentation data travels here. */
export type DeployData = {
  team: Team;
  map: string;
  mode: ModeId;
  privateRoom: boolean;
  stage: 'deploy' | 'respawn' | 'queue';
  wait: number;
  /** Shared team lives in Heroes vs Villains, personal battle points in post modes. */
  balance: number;
  role: ClassId | HeroId;
  selected: string | null;
  front: string;
  posts: { id: string; owner: Team | null; unsafe: boolean }[];
  relay: string | null;
  defeat: string;
  thirdPerson: boolean;
  classArmor: boolean;
};

export const postName = (name: string) => name.replace(/^the /i, '').replace(/^./, (s) => s.toUpperCase());
