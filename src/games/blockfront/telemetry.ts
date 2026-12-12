import type { Vec3 } from '@platform';
import type { ClassId } from './classes';
import type { HeroId } from './heroes/defs';
import type { ModeId } from './modes';
import type { Team } from './teams';

/** Compact snapshots. Static geometry and names already live on both sides. */
export interface PostState {
  id: string;
  owner: Team | null;
  control: number;
  moving: Team | null;
  count: [number, number];
}

export interface BattleState {
  map: string;
  mode: ModeId;
  time: string;
  tickets: [number, number];
  posts: PostState[];
  relay: { id: string; next: string; left: number } | null;
}

export interface SoldierState {
  team: Team;
  role: ClassId;
  hero: HeroId | null;
  points: number;
  cost: number;
  ready: boolean;
  cooldown: number;
  duration: number;
  zone: string | null;
  scanned: boolean;
  backupCooldown: number;
}

/** A team's last request for help. The marker stays where the call was made. */
export interface Backup {
  caller: string;
  at: Vec3;
  responders: string[];
}

export interface RadarState {
  friends: string[];
  enemies: string[];
  heroes: string[];
  backup?: Backup;
}

export interface SkillEvent {
  cls: ClassId;
  id: string;
  at: Vec3;
}
