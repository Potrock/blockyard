import type { Vec3 } from '@platform';
import type { Sail } from './boat';

/** The host sends changes only, plus a slow heading update for the boat. */
export interface VoyageDisplay {
  stop: number;
  goal: number;
  lit: number;
  coins: number;
  provisions: number;
  fish: number;
  energy: number;
  sail: Sail;
  level: number;
  action: string;
  key: 'use' | 'fish' | 'eat' | 'chart' | '';
  hint: string;
  target: Vec3 | null;
  label: string;
  /** Remaining seconds before a line goes slack. Negative until the bite. */
  bite: number | null;
  cast: Vec3 | null;
  cork: number | null;
  /** Yaw in radians, speed in m/s. */
  sailing: { bearing: number; speed: number } | null;
  clock: number;
  /** Bit per unclaimed supply raft. */
  salvage: number;
  current: boolean;
}

export const shipColours = {
  coral: { label: 'Coral', color: '#ff6443' },
  teal: { label: 'Reef', color: '#11a5bd' },
  sun: { label: 'Marigold', color: '#ffa82d' },
  night: { label: 'Midnight', color: '#263a59' },
} as const;
