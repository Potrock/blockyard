import type { MenuHandle, Player } from '@platform';
import type { ClassId } from './classes';
import type { HeroId } from './heroes/defs';
import { MAPS, type MapSpec, type PostSpec } from './map';
import { MODES, type Mode } from './modes';
import type { Team } from './teams';
import type { Backup } from './telemetry';

/**
 * The match being played, as the server's parts share it (`server.ts` runs it, `conquest.ts` the
 * command posts and the tickets, `bots.ts` asks who's on whose side and where to go). Each room is
 * a worker of its own, so this is that room's.
 */

export interface Fighter {
  player: Player;
  team: Team;
  /** Live equipment and the next deployment are independent. */
  cls: ClassId;
  nextClass: ClassId;
  /** Stable bot roster slot, so a replacement fills the hole a departing teammate left. */
  botSlot: number;
  ready: boolean;
  /** First deployment. The fighter waits at base until the briefing closes. */
  staging: boolean;
  /** The last menu state sent. Refresh only on actual changes. */
  menuKey: string;
  lastDefeat: string;
  powerReady: number;
  backupReady: number;
  powerUntil: number;
  revealedUntil: number;
  /** Recent damage by enemy id, cleared on death. */
  contributors: Map<string, { at: number; damage: number }>;
  assists: number;
  /** The hero they are now (null: a trooper). */
  hero: HeroId | null;
  /** The hero they've picked to spawn as next (paid for when they spawn). */
  wantHero: HeroId | null;
  /** The hero they were last (Heroes vs Villains: they come back as them). */
  lastHero: HeroId | null;
  /** The post they've picked to spawn at (null: wherever's best). */
  spawnAt: string | null;
  /** Battle points in hand: earned in the fight, spent on heroes. */
  bp: number;
  /** Battle points earned this match, spent or not (the end screen). */
  earned: number;
  /** The heroes they've played this match, in the order they first took them (the end screen). */
  heroesPlayed: HeroId[];
  score: number;
  kills: number;
  deaths: number;
  captures: number;
  /** Partial seconds spent keeping an enemy from scoring on an objective. */
  contestTime: number;
  /** When they died (-1: alive). */
  diedAt: number;
  /** Their last shot: they show on the other side's radar for a moment. */
  firedAt: number;
  /** Fractional cooling per equipped item, discarded with this loadout. */
  coolant: Map<string, number>;
  menu: MenuHandle | null;
  /** What their radar shows now (only changes go out). */
  radar: string;
  status: string;
  /** Seen from over their shoulder (the default), or through their eyes (V). */
  thirdPerson: boolean;
  /** Class-specific armour or the player's Locker avatar in uniform. */
  classArmor: boolean;
}

/** A command post as the match has it. */
export interface Post {
  spec: PostSpec;
  owner: Team | null;
  /** Who holds it how firmly: +1 the Rebels', -1 the Empire's, 0 nobody's. */
  control: number;
  /** Living fighters of each side standing in it now. */
  count: [number, number];
  /** Both sides in it: it doesn't move. */
  contested: boolean;
  /** Which way it's going (a side taking it), or null. */
  moving: Team | null;
}

export const match = {
  fighters: new Map<string, Fighter>(),
  mode: MODES.conquest as Mode,
  map: MAPS[0] as MapSpec,
  phase: 'playing' as 'playing' | 'over',
  /** Reinforcements each side has left. */
  tickets: [0, 0] as [number, number],
  posts: [] as Post[],
  relay: null as { live: Post; next: Post; left: number } | null,
  backup: new Map<Team, { marker: Backup; until: number }>(),
};

export const fighterOf = (p: Player): Fighter | undefined => match.fighters.get(p.id);

export const teamOf = (p: Player): Team | null => match.fighters.get(p.id)?.team ?? null;

/** Whether `a` may hurt `b` (and bots go for them): the other side. */
export function hostile(a: Player, b: Player): boolean {
  if (a === b || fighterOf(b)?.staging) return false;
  const ta = teamOf(a);
  const tb = teamOf(b);
  return ta === null || tb === null || ta !== tb;
}

export const teamFighters = (t: Team): Fighter[] => [...match.fighters.values()].filter((f) => f.team === t);
