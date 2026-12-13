import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Accounts } from './accounts';
import type { GameLibrary } from './library';
import { DraftError } from './drafts';
import { assetSheet } from './asset-sheet';
import { pngImage } from './png';
import { packSummary } from '../api/asset-guide';
import { readAssetPack, type AssetPack } from '../api/asset-pack';
import {
  coverSize,
  packTerms,
  type MarketPage,
  type MarketQuery,
  type MarketReport,
  type MarketReview,
  type PackOffer,
  type PackRelease,
  type PackTicket,
} from '../market';
import { PREVIEW_ID } from '../package/link';

const id = () => randomBytes(12).toString('hex');
const pageSize = 16;
const missing = () => new DraftError('This release is unavailable. Refresh the marketplace.', 409);

interface Item {
  listing: string;
  version: string;
  latest: string;
  seller: string | null;
  creator: string | null;
  active: number;
  serial: number;
  summary: string;
  description: string;
  price: number;
  game: string | null;
  owned: string | null;
  banned: number;
}

function artwork(pack: AssetPack, cover?: string) {
  if (pack.prefabs?.length) {
    const art = assetSheet(pack, pack.finish, 'iso', coverSize, pack.prefabs[0].id).image;
    if (art) return art.data;
  }
  if (pack.assets.length) {
    const preview = { ...pack, assets: pack.assets.slice(0, 4), models: [], prefabs: undefined };
    return assetSheet(preview, pack.finish, 'iso', preview.assets.length > 1 ? 100 : 160).image!.data;
  }
  if (!cover) return null;
  // Studio sends only a fixed-size pixel array rendered by the seller. Never
  // decode a client-provided image file or put an external URL in the catalog.
  const pixels = Buffer.from(cover, 'base64');
  const row = coverSize * 4;
  if (pixels.length !== row * coverSize || pixels.toString('base64') !== cover) throw new DraftError('Expected a 192 × 192 RGBA cover.');
  const image = Buffer.alloc((row + 1) * coverSize);
  for (let y = 0; y < coverSize; y++) pixels.copy(image, y * (row + 1) + 1, y * row, y * row + row);
  return pngImage(coverSize, coverSize, image).data;
}

/** Public snapshots are independent of drafts and private packs. One acquisition
 * unlocks the listing, including updates. Keep the acquired version available
 * even after delisting. Large payloads never participate in catalog searches. */
export class PackMarket {
  private previews = new Map<string, { sheet: ReturnType<typeof assetSheet>; bytes: number }>();
  private previewBytes = 0;

  constructor(
    private db: DatabaseSync,
    private accounts: Accounts,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS pack_listings (
      id TEXT PRIMARY KEY, seller TEXT REFERENCES accounts(id) ON DELETE SET NULL, pack TEXT NOT NULL,
      latest TEXT NOT NULL, active INTEGER NOT NULL, changed INTEGER NOT NULL,
      UNIQUE(seller,pack));
    CREATE TABLE IF NOT EXISTS pack_releases (
      version TEXT PRIMARY KEY, listing TEXT NOT NULL REFERENCES pack_listings(id) ON DELETE CASCADE,
      serial INTEGER NOT NULL, summary TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL,
      game TEXT, bytes INTEGER NOT NULL, cover TEXT, UNIQUE(listing,serial));
    CREATE TABLE IF NOT EXISTS pack_originals (
      version TEXT PRIMARY KEY REFERENCES pack_releases(version) ON DELETE CASCADE, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pack_orders (
      buyer TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, listing TEXT NOT NULL,
      version TEXT NOT NULL REFERENCES pack_releases(version), paid INTEGER NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY(buyer,listing));
    CREATE INDEX IF NOT EXISTS orders_by_listing ON pack_orders(listing);
    CREATE INDEX IF NOT EXISTS orders_by_version ON pack_orders(version);
    CREATE INDEX IF NOT EXISTS pack_latest ON pack_listings(active,changed);
    CREATE TABLE IF NOT EXISTS pack_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, reporter TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      version TEXT NOT NULL REFERENCES pack_releases(version) ON DELETE CASCADE,
      reason TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(reporter,version));
    CREATE INDEX IF NOT EXISTS pack_reports_by_version ON pack_reports(version);`);
  }

  private transact<T>(fn: () => T) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private sponsored(seller: string, game: string, lib: GameLibrary) {
    const r = lib.record(game);
    return !PREVIEW_ID.test(game) && !!r?.current && r.home === 'approved' && r.owners.includes(seller) && !lib.broken(game);
  }

  private available(row: Item, lib: GameLibrary) {
    return (
      row.active === 1 &&
      row.latest === row.version &&
      !!row.seller &&
      !row.banned &&
      (!row.price || (!!row.game && this.sponsored(row.seller, row.game, lib)))
    );
  }

  private sql() {
    return `SELECT l.id AS listing,l.seller,l.latest,l.active,a.name AS creator,
      r.version,r.summary,r.serial,r.description,r.price,r.game, o.version AS owned,
      EXISTS(SELECT 1 FROM bans WHERE account=l.seller) AS banned
      FROM pack_listings l
      LEFT JOIN accounts a ON a.id=l.seller
      LEFT JOIN pack_orders o ON o.listing=l.id AND o.buyer=?
      JOIN pack_releases r ON r.listing=l.id`;
  }

  private info(row: Item, user: string, lib: GameLibrary, covers = false): PackRelease {
    const mine = row.seller === user;
    const suspended = row.active === -1;
    const totals = this.db
      .prepare('SELECT count(*) AS n, COALESCE(sum(paid),0) AS paid FROM pack_orders WHERE listing=?')
      .get(row.listing)!;
    const cover = covers && !suspended && this.db.prepare('SELECT cover FROM pack_releases WHERE version=?').get(row.version)?.cover;
    const update =
      row.latest !== row.version &&
      (this.db.prepare(this.sql() + ' WHERE l.id=? AND r.version=l.latest').get(user, row.listing) as unknown as Item | undefined);
    return {
      listing: row.listing,
      version: row.version,
      number: row.serial,
      description: row.description,
      price: row.price,
      game: row.game ?? undefined,
      pack: JSON.parse(row.summary),
      creator: row.creator ?? 'Former creator',
      owned: !!row.owned,
      mine,
      suspended,
      active: this.available(row, lib),
      newer: !!update && this.available(update, lib),
      installs: Number(totals.n),
      creditSales: mine ? Number(totals.paid) : undefined,
      cover: cover ? String(cover) : undefined,
    };
  }

  private balance(user: string) {
    return Number(this.db.prepare('SELECT balance FROM wallets WHERE account=?').get(user)?.balance ?? 100);
  }

  browse(user: string, query: MarketQuery, lib: GameLibrary): MarketPage {
    const filter = query.scope ?? 'all',
      skip = query.offset ?? 0,
      search = query.search?.trim().toLowerCase() ?? '';
    const where =
      filter === 'owned'
        ? 'r.version=o.version'
        : filter === 'mine'
          ? 'r.version=l.latest AND l.seller=?'
          : 'l.active=1 AND r.version=l.latest';
    const args = filter === 'mine' ? [user, user] : [user];
    if (query.listing) args.push(query.listing);
    const entries = this.db.prepare(
      this.sql() +
        ` WHERE ${where} ${query.listing ? 'AND l.id=?' : ''}
      ORDER BY l.changed DESC, l.id`,
    );
    const packs: PackRelease[] = [];
    let matched = 0,
      next: number | undefined;
    for (const raw of entries.iterate(...args)) {
      const row = raw as unknown as Item;
      if (filter === 'all' && !this.available(row, lib)) continue;
      if (search) {
        const pack = JSON.parse(row.summary) as PackRelease['pack'];
        const names = [
          row.creator,
          row.description,
          pack.id,
          pack.name,
          pack.finish,
          ...(pack.prefabs ?? []).flatMap((p) => p.actions),
          ...[...pack.assets, ...pack.models, ...(pack.prefabs ?? [])].flatMap((asset) => [asset.id, asset.name]),
        ];
        if (!names.join(' ').toLowerCase().includes(search)) continue;
      }
      if (matched++ < skip) continue;
      if (packs.length === pageSize) {
        next = skip + pageSize;
        break;
      }
      packs.push(this.info(row, user, lib, query.covers));
    }
    return {
      packs,
      next,
      balance: this.balance(user),
      terms: packTerms,
      games: lib
        .records()
        .filter((r) => this.sponsored(user, r.id, lib))
        .map((r) => r.id),
    };
  }

  private lookup(user: string, ticket: PackTicket, lib: GameLibrary) {
    const row = this.db.prepare(this.sql() + ' WHERE l.id=? AND r.version=?').get(user, ticket.listing, ticket.version) as unknown as
      | Item
      | undefined;
    if (!row || row.active === -1 || (!this.available(row, lib) && row.owned !== row.version && row.seller !== user)) throw missing();
    return row;
  }

  private original(version: string) {
    const stored = this.db.prepare('SELECT payload FROM pack_originals WHERE version=?').get(version);
    if (!stored) throw missing();
    return readAssetPack(JSON.parse(String(stored.payload)));
  }

  /** Check authorization on every hit. Only static, versioned contact sheets
   * are cached, never the private pack, access decision or buyer details. */
  private sheet(version: string, view: 'iso' | 'front' | 'back', prefab?: string) {
    const key = version + '/' + view + '/' + (prefab ?? '');
    const hit = this.previews.get(key);
    if (hit) {
      this.previews.delete(key);
      this.previews.set(key, hit);
      return hit.sheet;
    }
    const original = this.original(version);
    if (prefab && !original.prefabs?.some((d) => d.id === prefab)) throw new DraftError('Unknown prefab in the selected release.');
    const sheet = assetSheet(original, undefined, view, undefined, prefab ?? (view === 'iso' ? original.prefabs?.[0]?.id : undefined));
    const bytes = Buffer.byteLength(JSON.stringify(sheet));
    this.previews.set(key, { sheet, bytes });
    this.previewBytes += bytes;
    for (const [old, item] of this.previews) {
      if (this.previewBytes <= 8 * 1024 * 1024 && this.previews.size <= 96) break;
      this.previews.delete(old);
      this.previewBytes -= item.bytes;
    }
    return sheet;
  }

  preview(user: string, ticket: PackTicket, lib: GameLibrary, view: 'iso' | 'front' | 'back' = 'iso', prefab?: string) {
    const row = this.lookup(user, ticket, lib);
    const sheet = this.sheet(row.version, view, prefab);
    const cover = !sheet.image && this.db.prepare('SELECT cover FROM pack_releases WHERE version=?').get(row.version)?.cover;
    return {
      ...sheet,
      listing: row.listing,
      version: row.version,
      terms: packTerms,
      creator: row.creator,
      price: row.price,
      owned: !!row.owned,
      ...(cover
        ? {
            image: { type: 'image' as const, mimeType: 'image/png' as const, data: String(cover) },
            preview: 'Creator-supplied cover. Inspect models in Studio.',
          }
        : {}),
    };
  }

  publish(user: string, pack: AssetPack, offer: PackOffer, lib: GameLibrary) {
    if (!offer.confirmRights || this.accounts.banned(user)) throw new DraftError('Confirm you may share these assets.', 403);
    if (offer.price && (!offer.game || !this.sponsored(user, offer.game, lib)))
      throw new DraftError('Paid releases require an approved game you own. Free sharing is available separately.');
    const version = id(),
      payload = JSON.stringify(pack),
      bytes = Buffer.byteLength(payload);
    const summary = JSON.stringify(packSummary(pack));
    return this.transact(() => {
      const prev = this.db.prepare('SELECT id,latest,active FROM pack_listings WHERE seller=? AND pack=?').get(user, pack.id);
      if (prev && prev.active === -1) throw new DraftError('This listing was removed by a moderator.', 403);
      if (prev?.latest !== offer.previous) throw new DraftError('Listing changed. Check your shared packs before replacing.', 409);
      const cover = artwork(pack, offer.cover);
      const listing = prev ? String(prev.id) : id();
      const used = this.db
        .prepare(
          `SELECT count(DISTINCT l.id) AS total, COALESCE(sum(bytes),0) AS bytes FROM pack_listings l
        JOIN pack_releases r ON r.listing=l.id WHERE l.seller=?`,
        )
        .get(user)!;
      if ((!prev && Number(used.total) >= 32) || Number(used.bytes) + bytes > 384 * 1024 * 1024)
        throw new DraftError('This account has reached its shared pack storage limit.');
      const serial = Number(this.db.prepare('SELECT max(serial) AS n FROM pack_releases WHERE listing=?').get(listing)?.n ?? 0) + 1;
      this.db
        .prepare(
          `INSERT INTO pack_listings(id,seller,pack,latest,active,changed) VALUES(?,?,?,?,1,?)
        ON CONFLICT(id) DO UPDATE SET active=1,latest=excluded.latest,changed=excluded.changed`,
        )
        .run(listing, user, pack.id, version, Date.now());
      this.db
        .prepare('INSERT INTO pack_releases VALUES (?,?,?,?,?,?,?,?,?)')
        .run(version, listing, serial, summary, offer.description, offer.price, offer.price ? offer.game! : null, bytes, cover);
      this.db.prepare('INSERT INTO pack_originals VALUES (?,?)').run(version, payload);
      if (prev) this.prune(listing);
      return this.info(this.lookup(user, { listing, version }, lib), user, lib);
    });
  }

  hide(user: string, ticket: PackTicket) {
    const result = this.db
      .prepare('UPDATE pack_listings SET active=0 WHERE seller=? AND id=? AND latest=? AND active=1')
      .run(user, ticket.listing, ticket.version);
    if (!result.changes) throw missing();
    return { hidden: ticket.listing };
  }

  private prune(listing: string) {
    this.db
      .prepare(
        `DELETE FROM pack_releases WHERE listing=?
      AND NOT EXISTS (SELECT 1 FROM pack_listings WHERE id=? AND seller IS NOT NULL AND latest=pack_releases.version)
      AND NOT EXISTS (SELECT 1 FROM pack_orders WHERE version=pack_releases.version)
      AND NOT EXISTS (SELECT 1 FROM pack_reports WHERE version=pack_releases.version)`,
      )
      .run(listing, listing);
  }

  /** A paid first acquisition requires a separate, browser-only command. A
   * retry after a lost response returns the original order without a second debit. */
  acquire(user: string, ticket: PackTicket, lib: GameLibrary, confirmedPrice?: number) {
    return this.transact(() => {
      const row = this.lookup(user, ticket, lib);
      if (row.seller === user) throw new DraftError('This pack is already yours.');
      if (!row.owned) {
        if (!row.seller || !this.available(row, lib)) throw missing();
        if (row.price && confirmedPrice === undefined) throw new DraftError('Confirm this credit purchase in Studio first.', 403);
        if (confirmedPrice !== undefined && row.price !== confirmedPrice)
          throw new DraftError('Price changed. Refresh the marketplace.', 409);
        if (row.price) {
          const create = this.db.prepare('INSERT OR IGNORE INTO wallets(account) VALUES(?)');
          create.run(user);
          create.run(row.seller);
          if (
            !this.db.prepare('UPDATE wallets SET balance=balance-? WHERE account=? AND balance>=?').run(row.price, user, row.price).changes
          )
            throw new DraftError('Not enough credits.');
          this.db.prepare('UPDATE wallets SET balance=balance+?, earned=earned+? WHERE account=?').run(row.price, row.price, row.seller);
        }
        this.db.prepare('INSERT INTO pack_orders VALUES (?,?,?,?,?)').run(user, row.listing, row.version, row.price, Date.now());
      }
      return { listing: row.listing, version: row.version, balance: this.balance(user), spent: row.owned ? 0 : row.price };
    });
  }

  copy(user: string, ticket: PackTicket, lib: GameLibrary) {
    const row = this.lookup(user, ticket, lib);
    if (!row.owned && row.seller !== user) throw new DraftError('Get this pack before copying it to your library.', 403);
    const pack = this.original(row.version);
    return {
      pack,
      origin: { listing: row.listing, version: row.version, creator: row.creator ?? 'Former creator', name: pack.name, number: row.serial },
    };
  }

  report(user: string, ticket: PackTicket, lib: GameLibrary, reason: string) {
    const row = this.lookup(user, ticket, lib);
    if (row.seller === user) throw new DraftError('Unlist your own pack from My listings.');
    if (!reason.trim() || reason.length > 500) throw new DraftError('Please explain in 1–500 characters.');
    const now = Date.now();
    const recent = this.db.prepare('SELECT count(*) AS n FROM pack_reports WHERE reporter=? AND at>?').get(user, now - 600_000);
    if (Number(recent?.n) >= 5) throw new DraftError('Please wait a few minutes before reporting more packs.', 429);
    this.db
      .prepare('INSERT OR IGNORE INTO pack_reports(reporter,version,reason,at) VALUES(?,?,?,?)')
      .run(user, row.version, reason.trim(), now);
    return { reported: true };
  }

  /** Moderation keeps a reference to the exact reported release across updates.
   * Only admins may request its static preview, even after a takedown. */
  moderation() {
    const reports = this.db
      .prepare(
        `SELECT t.id,t.at,t.reason,r.listing,t.version,r.serial AS number,
        json_extract(r.summary,'$.name') AS name,r.description,l.latest,l.active,
        coalesce(a.name,'Former creator') AS creator,coalesce(b.name,'Former player') AS reporter
      FROM pack_reports t JOIN pack_releases r ON t.version=r.version JOIN pack_listings l ON l.id=r.listing
      LEFT JOIN accounts a ON a.id=l.seller LEFT JOIN accounts b ON b.id=t.reporter
      ORDER BY t.at,t.id LIMIT 200`,
      )
      .all()
      .map(({ active, ...r }) => ({ ...r, suspended: active === -1 })) as MarketReport[];
    const removed = this.db
      .prepare(
        `SELECT l.id AS listing,l.latest AS version,r.serial AS number,
        json_extract(r.summary,'$.name') AS name,a.name AS creator
      FROM pack_listings l JOIN pack_releases r ON r.version=l.latest JOIN accounts a ON a.id=l.seller
      WHERE l.active=-1 ORDER BY l.changed DESC`,
      )
      .all() as unknown as MarketReview[];
    return { reports, removed };
  }

  reportArt(id: number) {
    const row = this.db
      .prepare(
        `SELECT r.cover,r.version FROM pack_reports t JOIN pack_releases r ON t.version=r.version
      WHERE t.id=?`,
      )
      .get(id);
    if (!row) return;
    return { image: this.sheet(String(row.version), 'iso').image?.data ?? row.cover };
  }

  resolve(id: number) {
    return this.transact(() => {
      const row = this.db
        .prepare(
          `SELECT r.listing FROM pack_reports t JOIN pack_releases r ON t.version=r.version
        WHERE t.id=?`,
        )
        .get(id);
      if (!row) return false;
      this.db.prepare('DELETE FROM pack_reports WHERE id=?').run(id);
      this.prune(String(row.listing));
      return true;
    });
  }

  moderate(ticket: PackTicket, suspend: boolean) {
    // Restoring lets a seller opt back in. It never republishes on their behalf.
    return !!this.db
      .prepare(
        `UPDATE pack_listings SET active=?,changed=? WHERE id=? AND latest=?
      AND active ${suspend ? '<>' : '='} -1`,
      )
      .run(suspend ? -1 : 0, Date.now(), ticket.listing, ticket.version).changes;
  }

  forget(user: string) {
    this.previews.clear();
    this.previewBytes = 0;
    this.transact(() => {
      const listings = this.db
        .prepare('SELECT id FROM pack_listings WHERE seller=? UNION SELECT listing FROM pack_orders WHERE buyer=?')
        .all(user, user);
      this.db.prepare('DELETE FROM pack_orders WHERE buyer=?').run(user);
      this.db
        .prepare(
          `DELETE FROM pack_reports WHERE version IN
        (SELECT r.version FROM pack_releases r JOIN pack_listings l ON l.id=r.listing WHERE l.seller=?)`,
        )
        .run(user);
      this.db.prepare('UPDATE pack_listings SET active=min(active,0),seller=NULL WHERE seller=?').run(user);
      for (const { id } of listings) {
        this.prune(String(id));
        this.db
          .prepare('DELETE FROM pack_listings WHERE id=? AND seller IS NULL AND NOT EXISTS(SELECT 1 FROM pack_orders WHERE listing=?)')
          .run(id, id);
      }
    });
  }
}
