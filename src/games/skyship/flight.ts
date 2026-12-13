import { ISLES } from './world';

/** The wheel is located at its interpolated pose by each screen. */
export const FLIGHT = 'skyship.flight';
export interface Flight {
  ship: number;
  wheel: number;
  pilot: string | null;
  beacons: boolean[];
}

export const station = { x: 0.5, y: 4, z: 12.5 };
export const axle = { x: 0.5, y: 4.99, z: 11.55 };

export const COURSE = 'skyship.chart';
export interface Course {
  where: 'pier' | 'aboard' | 'ashore' | 'falling';
  /** Nearest available beacon, or the island just reached. */
  island: number;
  /** A passenger can always call the ship from an island. */
  lift: 'return' | 'land' | null;
  speed: number;
  seconds: number;
}

export const liftHeight = 9;
export const liftReach = 31;
export const deckHeight = (i: number) => ISLES[i].at.y + 1;

/** A suggestion, not a fixed order. A crew can approach from any side. */
export function destination(x: number, z: number, lit: readonly boolean[]) {
  let closest = Infinity,
    target = -1;
  for (let i = 0; i < ISLES.length; i++) {
    if (lit[i]) continue;
    const at = ISLES[i].at;
    const d = (at.x - x) ** 2 + (at.z - z) ** 2;
    if (d < closest) {
      closest = d;
      target = i;
    }
  }
  return target;
}
