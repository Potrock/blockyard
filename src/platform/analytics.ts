export interface GameDay {
  day: string;
  plays: number;
  signedIn: number;
  guests: number;
  seconds: number;
}
export interface Retention {
  day: number;
  eligible: number;
  returned: number;
}
export interface PlayMetrics {
  /** UTC date of the latest bucket. Today is incomplete. */
  today: string;
  days: GameDay[];
  /** Counts signed-in players only, with a completed UTC return day. */
  retention: Retention[];
  sessions: { under60: number; under300: number; under900: number; under1800: number; longer: number };
  /** Exact running builds, even when the author publishes during a session. */
  releases: { version: string | null; plays: number; seconds: number }[];
}
export interface CreatorReport {
  game: string;
  title: string;
  version: string | null;
  generated: string;
  activity: PlayMetrics | null;
  interest: { saved: number; ratings: number; up: number | null };
  sales: { kind: string; units: number; credits: number }[];
}
