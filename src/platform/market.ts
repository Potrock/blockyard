import type { packSummary } from './api/asset-guide';

export const packTerms = 'Creators may use and adapt this pack in games, including games shared for remix. Standalone resale and redistribution are excluded.';
export const coverSize = 192;
export type MarketScope = 'all' | 'mine' | 'owned';
export interface MarketQuery {
  scope?: MarketScope;
  search?: string;
  offset?: number;
  listing?: string;
  covers?: boolean;
}
export interface PackRelease {
  listing: string;
  version: string;
  number: number;
  pack: ReturnType<typeof packSummary>;
  creator: string;
  description: string;
  price: number;
  game?: string;
  owned: boolean;
  mine: boolean;
  active: boolean;
  /** New downloads are suspended during moderation. */
  suspended: boolean;
  newer: boolean;
  installs: number;
  creditSales?: number;
  cover?: string;
}
export interface MarketPage {
  packs: PackRelease[];
  next?: number;
  balance: number;
  terms: string;
  games: string[];
}
export interface PackOffer {
  description: string;
  price: number;
  game?: string;
  previous?: string;
  cover?: string;
  confirmRights: true;
}
export interface PackTicket {
  listing: string;
  version: string;
}
export interface PackOrigin extends PackTicket {
  creator: string;
  name: string;
  number: number;
  edited?: boolean;
}
export interface MarketReview extends PackTicket {
  name: string;
  creator: string;
  number: number;
}
export interface MarketReport extends MarketReview {
  id: number;
  at: number;
  reason: string;
  description: string;
  reporter: string;
  latest: string;
  suspended: boolean;
}
