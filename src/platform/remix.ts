/** A build version identifies compiled code. A snapshot also covers comments,
 * unused assets and other files that can change without changing the build. */
export interface RemixKey {
  game: string;
  version: string;
  snapshot: string;
}

export interface RemixCredit extends RemixKey {
  title: string;
  creator: string;
}

export interface RemixListing extends RemixCredit {
  template?: string;
  cover?: string;
  tagline: string;
  accent: string;
  tags: string[];
  files: number;
  bytes: number;
  at: string;
  open: string;
  play: string;
  origin?: RemixCredit;
}

export interface RemixPage {
  games: RemixListing[];
  next?: number;
  terms: string;
}

export interface RemixReview extends RemixKey {
  title: string;
  files: { path: string; bytes: number }[];
  bytes: number;
  terms: string;
  listed: boolean;
  enabled: boolean;
  canEnable: boolean;
  open?: string;
}

export const remixTerms = 'Other creators can copy these game files, change them and publish games based on this release with credit. Existing copies stay with them if you turn sharing off.';
