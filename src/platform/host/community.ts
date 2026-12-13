import { createHmac, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { Account, Accounts } from './accounts';
import type { Auth } from './auth';
import type { GameLibrary } from './library';
import type { GameDefinition } from '../api/types';
import { readScene } from '../api/scene';
import type { CommunityState, Destination, Friend, Listing, Party, Person, SocialSummary, VoiceState } from '../community';
import { FriendActivity } from './friend-activity';
import { DiscoverGames } from './discovery';
import { PackMarket } from './pack-market';
import type { Stats } from './stats';
import { PREVIEW_ID } from '../package/link';

const input = z.strictObject({
  action: z.enum([
    'view',
    'summary',
    'discovery',
    'save',
    'rate',
    'activity',
    'follow',
    'move',
    'visit',
    'profile',
    'visibility',
    'friend',
    'remove',
    'block',
    'unblock',
    'party',
    'invite',
    'join',
    'decline',
    'leave',
    'match',
    'cancel',
    'voice',
    'hangup',
    'signal',
    'list',
    'delist',
    'buy',
    'download',
  ]),
  target: z.string().min(1).max(80).optional(),
  game: z.string().max(32).optional(),
  enabled: z.boolean().optional(),
  vote: z.number().int().min(-1).max(1).optional(),
  description: z.strictObject({ type: z.enum(['offer', 'answer']), sdp: z.string().min(1).max(16384) }).optional(),
  kind: z.enum(['pass', 'cosmetic', 'experience', 'asset']).optional(),
  sku: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,40}$/)
    .optional(),
  title: z.string().trim().min(1).max(50).optional(),
  price: z.number().int().min(1).max(1000).optional(),
  pieces: z.array(z.unknown()).max(32).optional(),
});
interface World {
  stats?: Stats;
  canJoin?: (id: string, shard: number) => boolean;
  builtIn?: GameDefinition[];
  library?: GameLibrary;
  game: (id: string) => GameDefinition | undefined;
  privateRooms: boolean;
}
interface Offer {
  id: string;
  seller: string;
  game: string;
  kind: Listing['kind'];
  title: string;
  price: number;
  pieces: string | null;
  active: number;
}
interface Group {
  leader: string;
  code: string;
  game: string;
  members: Set<string>;
  expires: number;
  matched: boolean;
}
const person = ({ id, name }: Account): Person => ({ id, name });
const room = () => randomBytes(10).toString('hex');

// Optional coturn REST credentials. The browser gets a short-lived pass, never the
// signing key or the player's account id as a TURN username.
export function voiceServers(env: NodeJS.ProcessEnv = process.env, now = Date.now()): RTCIceServer[] {
  const servers: RTCIceServer[] = [];
  const { VOICE_STUN_URL: stun, VOICE_TURN_URL: turn, VOICE_TURN_SECRET: secret } = env;
  if (stun && /^stun:[^\s@/]+$/i.test(stun)) servers.push({ urls: stun });
  if (turn && secret && /^turns?:[^\s@/]+$/i.test(turn)) {
    const username = Math.floor(now / 1000) + 3600 + ':' + randomBytes(12).toString('hex');
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    servers.push({ urls: turn, username, credential });
  }
  return servers;
}

export class Community {
  readonly activity: FriendActivity;
  readonly discovery: DiscoverGames;
  readonly packs: PackMarket;
  private groups = new Map<string, Group>();
  private invited = new Map<string, Group>();
  private queue = new Map<string, { game: string; expires: number }>();
  private calls = new Map<string, { group: Group; expires: number; messages: VoiceState['messages'] }>();
  private limits = new Map<string, { until: number; count: number }>();
  constructor(
    private db: DatabaseSync,
    private accounts: Accounts,
  ) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS relationships (
        sender TEXT REFERENCES accounts(id) ON DELETE CASCADE,
        target TEXT REFERENCES accounts(id) ON DELETE CASCADE,
        state TEXT NOT NULL,PRIMARY KEY(sender,target));
      CREATE INDEX IF NOT EXISTS by_target ON relationships(target);
      CREATE TABLE IF NOT EXISTS profiles (account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS wallets (account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        balance INTEGER NOT NULL DEFAULT 100 CHECK(balance>=0),earned INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY,seller TEXT REFERENCES accounts(id) ON DELETE CASCADE,
        game TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,price INTEGER NOT NULL, pieces TEXT,active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS receipts (buyer TEXT REFERENCES accounts(id) ON DELETE CASCADE,item TEXT NOT NULL,game TEXT NOT NULL,
        price INTEGER NOT NULL,kind TEXT NOT NULL,at TEXT DEFAULT CURRENT_TIMESTAMP,asset TEXT,PRIMARY KEY(buyer,item));
    `);
    this.activity = new FriendActivity(db, (id) => this.changed(id));
    this.discovery = new DiscoverGames(db);
    this.packs = new PackMarket(db, accounts);
  }
  private state(a: string, b: string) {
    return this.db.prepare('SELECT state FROM relationships WHERE sender=? AND target=?').get(a, b)?.state;
  }
  private blocked(a: string, b: string) {
    return this.state(a, b) === 'block' || this.state(b, a) === 'block';
  }
  private friends(a: string, b: string) {
    return this.state(a, b) === 'friend' && this.state(b, a) === 'friend';
  }
  private profile(id: string) {
    return !!this.db.prepare('SELECT 1 FROM profiles WHERE account=?').get(id);
  }
  private members(g: Group): Party {
    return {
      matched: g.matched,
      game: g.game,
      code: g.code,
      leader: g.leader,
      members: [...g.members].map((id) => person(this.accounts.get(id)!)),
    };
  }
  // While the panel is open, invalidate just the affected accounts. No player
  // or game data travels over the stream. The next view rechecks permissions.
  private feeds = new Map<ServerResponse, string>();
  private changed(id: string) {
    for (const [res, owner] of this.feeds) if (owner === id && !res.write('data: changed\n\n')) res.end();
  }
  private watch(req: IncomingMessage, res: ServerResponse, id: string, auth: Auth) {
    if (this.feeds.size >= 512 || [...this.feeds.values()].filter((a) => a === id).length >= 4) {
      res.writeHead(204).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    this.feeds.set(res, id);
    const release = new URL(req.url ?? '/', 'http://server').searchParams.get('hub') === '1' ? this.activity.connect(id) : undefined;
    res.write('retry: 4000\n: open\n\n');
    const alive = setInterval(() => {
      if (auth.who(req)?.id !== id || !res.write(': live\n\n')) res.end();
    }, 25000);
    res.once('close', () => {
      clearInterval(alive);
      this.feeds.delete(res);
      release?.();
    });
  }
  stopStreams() {
    for (const res of this.feeds.keys()) res.end();
    this.feeds.clear();
  }
  private leave(id: string) {
    this.calls.delete(id);
    this.queue.delete(id);
    this.invited.delete(id);
    const g = this.groups.get(id);
    if (!g) return;
    g.members.delete(id);
    this.groups.delete(id);
    for (const [target, p] of this.invited)
      if (p === g) {
        this.invited.delete(target);
        this.changed(target);
      }
    for (const peer of g.members) this.changed(peer);
    if (g.leader === id) g.leader = [...g.members][0];
  }
  forget(id: string) {
    this.activity.forget(id);
    this.discovery.forget(id);
    this.packs.forget(id);
    for (const [res, owner] of this.feeds) if (owner === id) res.end();
    this.leave(id);
    this.limits.delete(id);
  }
  private nextSweep = 0;
  private expire() {
    const now = Date.now();
    if (now < this.nextSweep) return;
    this.nextSweep = now + 1000;
    for (const [id, g] of this.groups) if (g.expires < now) this.leave(id);
    for (const [id, v] of this.calls) if (v.expires < now) this.calls.delete(id);
    for (const [id, q] of this.queue) if (q.expires < now) this.queue.delete(id);
    for (const [id, l] of this.limits) if (l.until < now) this.limits.delete(id);
  }
  private wallet(id: string) {
    this.db.prepare('INSERT OR IGNORE INTO wallets(account) VALUES (?)').run(id);
    return this.db.prepare('SELECT * FROM wallets WHERE account=?').get(id)!;
  }
  private approved(w: World, game: string, seller: string) {
    const r = w.library?.record(game);
    return r?.current && r.home === 'approved' && r.owners.includes(seller) && !w.library?.broken(game);
  }
  private offer(id: string) {
    return this.db.prepare('SELECT * FROM offers WHERE id=? AND active=1').get(id) as unknown as Offer | undefined;
  }
  private owned(id: string, item: string) {
    return !!this.db.prepare('SELECT 1 FROM receipts WHERE buyer=? AND item=?').get(id, item);
  }
  passes(id: string, game: string) {
    return this.db
      .prepare("SELECT item FROM receipts WHERE buyer=? AND game=? AND kind='pass'")
      .all(id, game)
      .map((r) => String(r.item).split(':')[2]);
  }
  allowed(id: string | undefined, game: string, lib?: GameLibrary) {
    const r = lib?.record(game);
    if (!r?.current || r.home !== 'approved' || (id && r.owners.includes(id))) return true;
    const entry = this.offer(game + ':experience:entry');
    return !entry || !r.owners.includes(entry.seller) || (!!id && this.owned(id, entry.id));
  }
  private buy(id: string, item: string, price: number | undefined, w: World) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = this.offer(item);
      if (!r || r.price !== price || id === r.seller || !this.approved(w, r.game, r.seller))
        throw Error('Listing unavailable or price changed.');
      if (this.owned(id, item)) throw Error('Already purchased.');
      this.wallet(id);
      this.wallet(r.seller);
      if (r.kind === 'cosmetic') {
        const key = r.game + ':' + item.split(':')[2];
        if (!w.game(r.game)?.cosmetics?.[item.split(':')[2]] || !this.accounts.own(id, key))
          throw Error('Cosmetic unavailable or already owned.');
      }
      if (!this.db.prepare('UPDATE wallets SET balance=balance-? WHERE account=? AND balance>=?').run(price, id, price).changes)
        throw Error('Not enough credits.');
      this.db.prepare('UPDATE wallets SET balance=balance+?,earned=earned+? WHERE account=?').run(price, price, r.seller);
      this.db
        .prepare('INSERT INTO receipts(buyer,item,game,price,kind,asset) VALUES (?,?,?,?,?,?)')
        .run(id, item, r.game, price, r.kind, r.pieces);
      this.db.exec('COMMIT');
      this.changed(r.seller);
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  /** A private upload or a no-longer-listed game must disappear even if its
   * original connection is still alive. Recheck on display and at join time. */
  private listed(w: World, game: string) {
    if (PREVIEW_ID.test(game)) return;
    const record = w.library?.record(game);
    if (record && (!record.current || record.home !== 'approved' || w.library?.broken(game))) return;
    if (!record && w.builtIn && !w.builtIn.some((def) => def.id === game)) return;
    return w.game(game);
  }
  sales(game: string) {
    return this.db.prepare(`SELECT kind, count(*) AS units, sum(price) AS credits FROM (
      SELECT kind,price FROM receipts WHERE game=? UNION ALL
      SELECT 'pack', o.paid FROM pack_orders o JOIN pack_releases r ON o.version=r.version WHERE r.game=? AND o.paid>0
    ) GROUP BY kind ORDER BY credits DESC`).all(game,game)
      .map((r) => ({ kind: String(r.kind), units: Number(r.units), credits: Number(r.credits) }));
  }

  private online(id: string, w: World) {
    const active = this.activity.visibleTo(id);
    for (const [peer, item] of active) if (item.game && !this.listed(w, item.game)) active.delete(peer);
    return active;
  }

  /** Lightweight hub update. No list of accounts, room codes, wallets or products. */
  private summary(id: string, w: World): SocialSummary {
    const active = this.online(id, w);
    const pending = this.db.prepare(`SELECT COUNT(*) AS total FROM relationships a
      WHERE target=? AND state='friend' AND NOT EXISTS
      (SELECT 1 FROM relationships b WHERE b.sender=a.target AND b.target=a.sender AND b.state='friend')`).get(id)!;
    const group = this.groups.get(id);
    const invite = this.invited.get(id);
    return {
      account: id, online: active.size, playing: [...active.values()].filter((p) => p.game).length,
      requests: Number(pending.total), invitation: invite && this.accounts.get(invite.leader)?.name,
      party: group && { game: group.game, members: group.members.size, matched: group.matched },
    };
  }

  private view(a: Account, w: World): CommunityState {
    const id = a.id,
      wallet = this.wallet(id);
    const list = (query: string) =>
      this.db
        .prepare(query)
        .all(id)
        .map((r) => person(this.accounts.get(String(r.person))!));
    const friends: Friend[] = [],
      outgoing: Person[] = [];
    const active = this.online(id, w);
    for (const p of list("SELECT target AS person FROM relationships WHERE sender=? AND state='friend'")) {
      if (!this.friends(id, p.id)) {
        outgoing.push(p);
        continue;
      }
      const live = active.get(p.id);
      const game = live?.game;
      const playing = game && live.shard ? {
        game, title: w.game(game)!.title,
        available: this.allowed(id, game, w.library) && (w.canJoin?.(game, live.shard) ?? true),
      } : undefined;
      friends.push({ ...p, avatar: this.accounts.look(p.id).avatar ?? undefined, online: !!live, playing });
    }
    friends.sort((a, b) => Number(!!b.playing) - Number(!!a.playing) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    const g = this.groups.get(id),
      pending = this.invited.get(id);
    const receipts = this.db
      .prepare('SELECT item,price,asset IS NOT NULL AS download FROM receipts WHERE buyer=? ORDER BY at DESC')
      .all(id);
    const owned = new Set(receipts.map((r) => r.item));
    const market: Listing[] = [];
    const published = (w.library?.records() ?? []).filter((r) => r.current && r.home === 'approved' && !w.library!.broken(r.id));
    const rooms = w.privateRooms
      ? [...(w.builtIn ?? []).map((d) => d.id), ...published.map((r) => r.id)].filter(
          (game) => w.game(game)?.instances && this.allowed(id, game, w.library),
        )
      : [];
    for (const row of this.db
      .prepare('SELECT id,price,seller,game,title,kind FROM offers WHERE active=1 ORDER BY (seller=?) DESC,rowid DESC LIMIT 200')
      .all(id) as unknown as Offer[]) {
      const { id: item, price, seller, game, title, kind } = row;
      if (id !== seller && !this.approved(w, game, seller)) continue;
      market.push({ id: item, title, game, kind, price, seller, owned: owned.has(item) });
    }
    return {
      self: person(a),
      public: this.profile(id),
      sharing: this.activity.shares(id),
      friends,
      outgoing,
      incoming: list("SELECT sender AS person FROM relationships WHERE target=? AND state='friend'").filter((p) => !this.friends(id, p.id)),
      blocked: list("SELECT target AS person FROM relationships WHERE sender=? AND state='block'"),
      rooms,
      party: g && this.members(g),
      invited: pending && { game: pending.game, from: person(this.accounts.get(pending.leader)!) },
      queue: this.queue.get(id)?.game,
      credits: Number(wallet.balance),
      earnings: Number(wallet.earned),
      market,
      receipts: receipts.map((r) => ({ item: String(r.item), price: Number(r.price), download: !!r.download })),
      games: published
        .filter((r) => r.owners.includes(id))
        .map((r) => ({ id: r.id, cosmetics: Object.keys(w.game(r.id)?.cosmetics ?? {}) })),
    };
  }

  act(a: Account, raw: unknown, w: World): unknown {
    this.expire();
    const r = input.parse(raw),
      id = a.id,
      action = r.action;
    const limit = this.limits.get(id) ?? { until: Date.now() + 10000, count: 0 };
    if (limit.until < Date.now()) {
      limit.count = 0;
      limit.until = Date.now() + 10000;
    }
    if (++limit.count > 80) throw Error('Slow down.');
    this.limits.set(id, limit);
    const g = this.groups.get(id);
    if (action === 'summary') return this.summary(id, w);
    if (action === 'discovery') return this.discovery.view(id, w);
    if (action === 'rate' || action === 'save') {
      if (!r.game || (action === 'rate' ? r.vote === undefined : r.enabled === undefined)) throw Error('Choose a game and an action.');
      return this.discovery.choose(id, w, r.game, action === 'rate' ? { vote: r.vote! } : { save: r.enabled! });
    }
    if (action === 'follow') {
      const current = this.online(id, w).get(r.target ?? '');
      if (!current?.game || !current.shard || current.game !== r.game ||
          !this.allowed(id, current.game, w.library) || w.canJoin?.(current.game, current.shard) === false)
        throw Error('This friend’s room is no longer available. Refresh to see where they are.');
      return { game: current.game, shard: current.shard } satisfies Destination;
    }
    if (action === 'visit') {
      if (!g || g.game !== r.game || !w.privateRooms || !this.listed(w, g.game)?.instances || !this.allowed(id, g.game, w.library))
        throw Error('That party room is unavailable. Refresh to check your party.');
      return { game: g.game, room: g.code } satisfies Destination;
    }
    if (
      action === 'profile' ||
      action === 'friend' ||
      action === 'remove' ||
      action === 'block' ||
      action === 'unblock' ||
      action === 'invite'
    ) {
      const other = r.target && this.accounts.byName(r.target);
      if (!other || other.id === id) throw Error('Player not found.');
      const to = other.id;
      if (action === 'unblock') this.db.prepare("DELETE FROM relationships WHERE sender=? AND target=? AND state='block'").run(id, to);
      else if (action === 'block' || action === 'remove') {
        this.db
          .prepare("DELETE FROM relationships WHERE state='friend' AND ((sender=? AND target=?) OR (sender=? AND target=?))")
          .run(id, to, to, id);
        if (action === 'block') this.db.prepare("INSERT OR REPLACE INTO relationships VALUES (?,?,'block')").run(id, to);
        if (g?.members.has(to)) this.leave(id);
        if (this.invited.get(id)?.members.has(to)) this.invited.delete(id);
        if (this.invited.get(to)?.members.has(id)) this.invited.delete(to);
      } else {
        if (this.blocked(id, to)) throw Error('Player unavailable.');
        if (action === 'profile') {
          if (!this.profile(to) && !this.friends(id, to)) throw Error('Private profile.');
          const achievements = this.accounts.achievements(to);
          return {
            ...person(other),
            achievements: Object.values(achievements).reduce((n, i) => n + Object.keys(i).length, 0),
            wear: this.accounts.look(to).wear,
          };
        }
        if (action === 'friend') {
          if (Number(this.db.prepare('SELECT count(*) AS n FROM relationships WHERE sender=? OR target=?').get(id, id)?.n) >= 200)
            throw Error('Friend limit reached.');
          this.db.prepare("INSERT OR REPLACE INTO relationships VALUES (?,?,'friend')").run(id, to);
        }
        if (action === 'invite') {
          if (
            !g ||
            g.leader !== id ||
            g.matched ||
            g.members.size >= 4 ||
            !this.friends(id, to) ||
            g.members.has(to) ||
            [...g.members].some((m) => this.blocked(m, to))
          )
            throw Error('Invite a friend as party leader.');
          this.invited.set(to, g);
        }
      }
      if (action !== 'unblock') this.changed(to);
    } else if (action === 'activity') {
      this.activity.share(id, !!r.enabled);
    } else if (action === 'visibility') {
      this.db.prepare(r.enabled ? 'INSERT OR IGNORE INTO profiles VALUES (?)' : 'DELETE FROM profiles WHERE account=?').run(id);
    } else if (action === 'leave') this.leave(id);
    else if (action === 'decline') this.invited.delete(id);
    else if (action === 'cancel') this.queue.delete(id);
    else if (action === 'join') {
      const p = this.invited.get(id);
      if (
        !p ||
        !this.allowed(id, p.game, w.library) ||
        !w.privateRooms || !this.listed(w, p.game)?.instances ||
        p.members.size >= 4 ||
        !this.friends(id, p.leader) ||
        [...p.members].some((m) => this.blocked(m, id))
      )
        throw Error('Party unavailable.');
      this.leave(id);
      p.members.add(id);
      this.groups.set(id, p);
      for (const peer of p.members) if (peer !== id) this.changed(peer);
    } else if (action === 'move') {
      const game = r.game ?? '';
      if (!g || g.matched || g.leader !== id) throw Error('Only the party leader can change games.');
      if (game === g.game || !w.privateRooms || !this.listed(w, game)?.instances ||
          [...g.members].some((peer) => !this.allowed(peer, game, w.library)))
        throw Error('Choose another game that everyone in your party can play.');
      g.game = game;
      g.code = room();
      g.expires = Date.now() + 4 * 3600000;
      for (const [target, pending] of this.invited) if (pending === g) {
        this.invited.delete(target);
        this.changed(target);
      }
      for (const peer of g.members) if (peer !== id) this.changed(peer);
    } else if (action === 'party' || action === 'match') {
      const game = r.game ?? '';
      if (!w.privateRooms || !this.listed(w, game)?.instances || !this.allowed(id, game, w.library))
        throw Error('Choose a game with private rooms that you can play.');
      if (g) throw Error('Leave your current party first.');
      this.queue.delete(id);
      const group: Group = {
        leader: id,
        code: room(),
        game,
        expires: Date.now() + 4 * 3600000,
        members: new Set([id]),
        matched: action === 'match',
      };
      if (group.matched) {
        const match = [...this.queue].find(([peer, q]) => q.game === game && !this.blocked(id, peer));
        if (!match) {
          this.queue.set(id, { game, expires: Date.now() + 60000 });
          return this.view(a, w);
        }
        const [peer] = match;
        this.queue.delete(peer);
        group.members.add(peer);
        this.groups.set(peer, group);
        this.changed(peer);
      }
      this.invited.delete(id);
      this.groups.set(id, group);
    } else if (action === 'hangup') {
      this.calls.delete(id);
      return {};
    } else if (action === 'voice' || action === 'signal') {
      if (!g || g.matched) throw Error('Voice requires a friends party.');
      if (action === 'signal') {
        const c = this.calls.get(r.target ?? '');
        if (
          !r.target ||
          !r.description ||
          c?.group !== g ||
          this.calls.get(id)?.group !== g ||
          !this.friends(id, r.target) ||
          c.messages.length >= 12
        )
          throw Error('Peer unavailable.');
        c.messages.push({ from: id, description: r.description });
        return {};
      }
      const c = this.calls.get(id) ?? { group: g, expires: 0, messages: [] };
      c.expires = Date.now() + 10000;
      this.calls.set(id, c);
      const peers = [...g.members]
        .filter((m) => this.calls.get(m)?.group === g && this.friends(id, m))
        .map((m) => person(this.accounts.get(m)!));
      const iceServers = r.enabled && [...g.members].some((m) => this.friends(id, m)) ? voiceServers() : undefined;
      return { peers, iceServers, messages: c.messages.splice(0).filter((m) => peers.some((p) => p.id === m.from)) };
    } else if (action === 'download') {
      const receipt = this.db.prepare('SELECT asset FROM receipts WHERE buyer=? AND item=?').get(id, r.target ?? '');
      if (!receipt?.asset) throw Error('Scene unavailable.');
      return { pieces: JSON.parse(String(receipt.asset)) };
    } else if (action === 'list') {
      const { kind, price, title, game } = r;
      if (!game || !kind || !price || !title || !this.approved(w, game, id)) throw Error('Choose one of your approved games.');
      const sku = kind === 'experience' ? 'entry' : r.sku;
      if (!sku || (kind === 'cosmetic' && !Object.hasOwn(w.game(game)?.cosmetics ?? {}, sku))) throw Error('Choose a valid item key.');
      const key = [game, kind, sku].join(':');
      const existing = this.db.prepare('SELECT * FROM offers WHERE id=?').get(key);
      if (existing && existing.seller !== id) throw Error('Another creator owns this listing.');
      if (!existing && Number(this.db.prepare('SELECT count(*) n FROM offers WHERE game=?').get(game)?.n) >= 16)
        throw Error('Listing limit reached.');
      const pieces = kind === 'asset' ? readScene(r.pieces) : null;
      if (pieces && !pieces.length) throw Error('Select a scene containing objects.');
      this.db
        .prepare(
          'INSERT INTO offers VALUES(?,?,?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET title=excluded.title,price=excluded.price,active=1,pieces=excluded.pieces',
        )
        .run(key, id, game, kind, title, price, pieces ? JSON.stringify(pieces) : null);
    } else if (action === 'delist') this.db.prepare('UPDATE offers SET active=0 WHERE id=? AND seller=?').run(r.target ?? '', id);
    else if (action === 'buy') this.buy(id, r.target ?? '', r.price, w);
    if (action !== 'view') this.changed(id);
    return this.view(a, w);
  }

  async handle(req: IncomingMessage, res: ServerResponse, auth: Auth, w: World) {
    const send = (code: number, body: unknown) =>
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
    if (!auth.allowed(req.headers.origin)) return send(403, { error: 'Site unavailable.' });
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin!);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS')
      return res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' }).end();
    const a = auth.who(req);
    if (a && req.method === 'GET' && req.headers.accept?.includes('text/event-stream')) return this.watch(req, res, a.id, auth);
    if (!a || req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json'))
      return send(403, { error: 'Sign in first.' });
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 65536) return send(413, { error: 'Too large.' });
      }
      if (auth.who(req)?.id !== a.id) return send(403, { error: 'Sign in first.' });
      return send(200, this.act(a, JSON.parse(body), w));
    } catch (e) {
      return send(400, { error: e instanceof Error && e.constructor === Error && !('code' in e) ? e.message : 'Invalid request.' });
    }
  }
}
