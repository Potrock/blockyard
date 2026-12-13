export type XYZ = { x: number; y: number; z: number };

/** Inputs are indexed by player. Omit a player to release their buttons and keep their view. */
export type TestControls = {
  keys?: string[];
  yaw?: number;
  pitch?: number;
  click?: 'primary' | 'secondary';
  /** Select an answer in the currently displayed Studio dialogue once, at the start of this step. */
  answer?: 'yes' | 'no' | 'close';
};

export const metrics = [
  'distance',
  'x',
  'y',
  'z',
  'health',
  'grounded',
  'alive',
  'finished',
  'held',
  'leftProp',
  'rightProp',
  'vehicle',
  'talk',
  'dialogue',
  'messages',
  'pickups',
  'entities',
  'props',
] as const;
export type TestMetric = (typeof metrics)[number];

export interface TestCheck {
  metric: TestMetric;
  /** 0 is spawn, 1 is the end of the first step. Defaults to the final step. */
  step?: number;
  player?: number;
  /** Optional case-insensitive substring for text-based checks. */
  contains?: string;
  min?: number;
  max?: number;
}

export interface TestStep {
  label?: string;
  ticks: number;
  inputs?: TestControls[];
}

export interface TestPlan {
  players: number;
  seed: number;
  steps: TestStep[];
  probes?: XYZ[];
  radius: number;
  checks?: TestCheck[];
}

/** A test is private to the draft and revisioned independently of game builds. */
export interface TestRef {
  id: string;
  testRevision: string;
}
export interface TestSummary extends TestRef {
  title: string;
  players: number;
  ticks: number;
  steps: number;
  checks: number;
}
export interface SavedTest extends TestSummary {
  plan: TestPlan;
}
export type TestList = { revision: string; tests: TestSummary[]; test?: SavedTest };

export interface TestPlayer extends XYZ {
  player: number;
  yaw: number;
  pitch: number;
  health: number;
  alive: boolean;
  /** Whether this player earned the game's finish achievement. */
  finished?: boolean;
  grounded: boolean;
  held?: string;
  /** Active Carry action IDs sent to this player. Independent of inventory. */
  leftProp?: string;
  rightProp?: string;
  vehicle?: string;
  talk?: string;
  dialogue?: { title: string; text: string; yes: string; no: string };
  distance: number;
}

export interface TestFrame {
  tick: number;
  players: TestPlayer[];
  characters?: (XYZ & { id: string })[];
  entities: number;
  pickups: number;
  props: number;
}

export interface TestWorld {
  at: XYZ;
  /** Top left, increasing x right, z down. A question mark is an unloaded column. */
  grid: { x: number; z: number; rows: string[]; legend: Record<string, string>; minY: number | null; maxY: number | null };
  objects: (XYZ & { kind: 'entity' | 'prop' | 'pickup'; name: string; id: number })[];
  blocks: (XYZ & { block: string | null; solid: boolean | null; light: number | null })[];
}

export interface TestReport {
  seed: number;
  ticks: number;
  frames: TestFrame[];
  events: { tick: number; player: number; name: string; text: string; shared?: boolean }[];
  /** X and Z sampled every 6 ticks and at checkpoints. Omitted from compact MCP results. */
  trail?: { tick: number; players: [number, number][] }[];
  world: TestWorld;
  checks: (TestCheck & { tick: number; actual: number; observed?: string; passed: boolean })[];
  passed: boolean;
}

export interface TestResponse {
  revision: string;
  version: string;
  summary: string;
  elapsedMs: number;
  errors: string[];
  report?: TestReport;
  savedTest?: TestRef;
  mapKey?: { orientation: string; players: string[]; pickup: string; entity: string; prop: string; start: string };
  image?: { type: 'image'; mimeType: 'image/png'; data: string };
}
