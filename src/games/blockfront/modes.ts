/** Shared by the match rules, deploy screen and private room picker. */
export type ModeId = 'conquest' | 'overload' | 'hvv';

export const RELAY_SECONDS = 50;
export const RELAY_BP = 12;
/** Denying a capture earns points, but securing the objective is worth more. */
export const CONTEST_BP = 4;

export interface Mode {
  id: ModeId;
  name: string;
  goal: string;
  /** Fighters per side, including bots. */
  side: number;
  /** Starting reinforcements, signal strength or lives, depending on the mode. */
  tickets: number;
  unit: string;
  posts: boolean;
  heroes: boolean;
  time: number;
}

export const MODES: Record<ModeId, Mode> = {
  conquest: {
    id: 'conquest',
    name: 'Conquest',
    side: 10,
    tickets: 250,
    unit: 'Reinforcements',
    posts: true,
    heroes: false,
    time: 16 * 60,
    goal: 'Hold more posts and take down enemies to drain their reinforcements.',
  },
  overload: {
    id: 'overload',
    name: 'Overload',
    side: 7,
    tickets: 100,
    unit: 'Signal',
    posts: true,
    heroes: false,
    time: 7 * 60,
    goal: `Stay on the live relay to drain enemy signal. The relay moves every ${RELAY_SECONDS} seconds.`,
  },
  hvv: {
    id: 'hvv',
    name: 'Heroes vs Villains',
    side: 3,
    tickets: 20,
    unit: 'Lives',
    posts: false,
    heroes: true,
    time: 10 * 60,
    goal: 'Fight as a hero. Your team shares 20 lives. Take the other side down to zero.',
  },
};

export type MatchPlan = {
  mode: ModeId;
  map: string;
};

/** Every pairing once per cycle. No two neighbouring matches repeat a map or mode. */
export const ROTATION: MatchPlan[] = [
  { mode: 'conquest', map: 'spaceport' },
  { mode: 'overload', map: 'verdant' },
  { mode: 'hvv', map: 'frostline' },
  { mode: 'conquest', map: 'verdant' },
  { mode: 'overload', map: 'frostline' },
  { mode: 'hvv', map: 'spaceport' },
  { mode: 'conquest', map: 'frostline' },
  { mode: 'overload', map: 'spaceport' },
  { mode: 'hvv', map: 'verdant' },
];
