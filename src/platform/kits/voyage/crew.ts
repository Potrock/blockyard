import type { GameContext, Player, Vec3 } from '@platform';
import type { Island, Sail, SeaChart } from '@platform/art';
import { shipColours } from '@platform/art';

export interface VoyageOptions {
  /** The time to deplete a full energy bar at sea. Zero disables hunger. */
  endurance?: number;
  /** Coin reward for lighting a beacon. Defaults to 12. */
  bounty?: number;
  /** The name and journal text given by the harbour guide. */
  guide?: string;
  introduction?: string;
  /** Offer different challenges at each landmark. Defaults to true. */
  challenges?: boolean;
  /** A separate save slot when running multiple adventures in the same game. */
  saveKey?: string;
  onLight?(game: GameContext, player: Player, island: Island): void;
  onComplete?(game: GameContext, crew: readonly Player[]): void;
}

interface Fleet {
  coins: number;
  level: number;
  sail: Sail;
  owned: Sail[];
  voyages: number;
  catch: number;
}

export interface Sailor {
  p: Player;
  saveKey: string;
  fleet: Fleet;
  goal: number | null;
  energy: number;
  fish: number;
  provisions: number;
  castAfter: number;
  helped: boolean;
  shore: number;
  atSea: number;
  warning: number;
  next: number;
  last: string;
  /** A tap near the boat must not immediately undo launch. */
  castOff: number;
}

export function sailor(p: Player, saveKey: string): Sailor {
  const stored = p.store.get<Partial<Fleet>>(saveKey);
  const owned: Sail[] = ['coral'];
  for (const c of Object.keys(shipColours) as Sail[])
    if (c !== 'coral' && Array.isArray(stored?.owned) && stored.owned.includes(c)) owned.push(c);
  const amount = (n?: number, max = 999999) => Number.isSafeInteger(n) ? Math.min(max, Math.max(0, n!)) : 0;
  const fleet = {
    coins: amount(stored?.coins), level: amount(stored?.level, 3), voyages: amount(stored?.voyages),
    catch: amount(stored?.catch), owned, sail: stored?.sail && owned.includes(stored.sail) ? stored.sail : owned[0],
  };
  return {
    p, fleet, saveKey,
    goal: null, energy: 100, fish: 0, provisions: 2, castAfter: 0,
    helped: false, shore: 0, atSea: 0, warning: 100, next: 0, last: '', castOff: -1,
  };
}

export function save(s: Sailor) {
  s.p.store.set(s.saveKey, { ...s.fleet, owned: [...s.fleet.owned] });
}
export function pay(s: Sailor, n: number) {
  s.fleet.coins = Math.min(999999, s.fleet.coins + n);
  save(s);
}
export function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y);
}
export function keelCost(level: number) {
  return [18, 35, 56][level];
}
export const sailCost = 10;
export const fishPrice = 5;

export function trade(s: Sailor, what: string): string | null {
  const { fleet } = s;
  if (what === 'sell') {
    if (s.fish === 0) return 'Catch fish near a pier with F.';
    const n = s.fish * fishPrice;
    s.fish = 0;
    pay(s, n);
    return 'Sold your catch for ' + n + ' coins';
  }
  if (what === 'ration') {
    if (s.provisions >= 8) return 'Pack full';
    if (fleet.coins < 2) return 'A ration costs 2 coins';
    ++s.provisions;
    pay(s, -2);
    return 'One ration packed';
  }
  if (what === 'keel') {
    const price = keelCost(fleet.level);
    if (!price) return null;
    if (price > fleet.coins) return 'Earn ' + (price - fleet.coins) + ' more coins first';
    ++fleet.level;
    pay(s, -price);
    return 'Fitted a level ' + fleet.level + ' keel';
  }
  if (!Object.hasOwn(shipColours, what)) return null;
  const color = what as Sail;
  if (!fleet.owned.includes(color)) {
    if (fleet.coins < sailCost) return 'A new sail costs ' + sailCost + ' coins';
    fleet.coins -= sailCost;
    fleet.owned.push(color);
  }
  fleet.sail = color;
  save(s);
  return shipColours[color].label + ' sail fitted';
}

/** Progress belongs to the crew, including tools and stones left by someone who disconnected. */
export interface Site {
  island: Island;
  open: boolean;
  timber: boolean;
  lit: boolean;
  fed: boolean;
  ripe: number;
  /** The state of the three locks on the mill, temple or caldera cache. */
  locks: number[];
}

export function prepare(plan: SeaChart, challenges: boolean): Site[] {
  return plan.islands.map((island) => {
    const n = island.kind === 'temple' || island.kind === 'mill' || island.kind === 'caldera';
    return {
      island, open: !island.index, lit: !island.index, timber: !island.index, ripe: 0,
      fed: !challenges || !['grove', 'lagoon'].includes(island.kind),
      locks: n && challenges ? [2, 3, 1] : [],
    };
  });
}
