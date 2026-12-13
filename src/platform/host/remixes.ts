import { createHash } from 'node:crypto';
import type { Accounts } from './accounts';
import { DraftError } from './drafts';
import type { GameLibrary, GameRecord } from './library';
import { PREVIEW_ID } from '../package/link';
import { coverName } from '../cover';
import { readGameZip } from '../package/zip';
import { remixTerms, type RemixCredit, type RemixKey, type RemixListing, type RemixPage, type RemixReview } from '../remix';

type Tree = Map<string, Uint8Array>;
const decoder = new TextDecoder('utf-8', { fatal: true });
const limit = { files: 1000, bytes: 16 * 1024 * 1024 };
const stale = () => new DraftError('That release has changed or is no longer shared. Refresh before continuing.',409);
const hash = (zip: Uint8Array) => createHash('sha256').update(zip).digest('hex').slice(0,24);
const same = (a: RemixKey, b: RemixKey) => a.game === b.game && a.version === b.version && a.snapshot === b.snapshot;

/** Inspect the uploaded archive only. Never accept a draft ID, preview ID or file
 * path in place of the release. Suppress common accidental credentials and local
 * databases, and always show the owner an inventory for their own review. */
function unpack(zip: Uint8Array) {
  const tree: Tree = new Map();
  try {
    const { root, files } = readGameZip(zip,limit);
    const prefix = root ? root + '/' : '';
    for (const [key,bytes] of files) {
      if (!key.startsWith(prefix)) continue;
      const path = key.slice(prefix.length);
      if (/(?:^|\/)(?:credentials(?:\.json)?|id_rsa|secrets?(?:\.\w+)?|[^/]+\.(?:pem|key|pfx|sqlite3?|db))$/i.test(path) ||
          Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).includes('-----BEGIN PRIVATE KEY-----'))
        throw Error('Remove sensitive files before sharing (' + path + ').');
      tree.set(path,bytes);
    }
  } catch (err) {
    throw new DraftError('Cannot share this release. ' + (err as Error).message);
  }
  return tree;
}

function settings(tree: Tree) {
  try {
    const raw = tree.get('blockyard.studio.json');
    if (raw) {
      const data = JSON.parse(decoder.decode(raw));
      if (data?.version === 1 && typeof data.project?.id === 'string' && typeof data.project?.title === 'string')
        return data;
    }
  } catch { /* A custom game can have unrelated settings. */ }
}

/** Change just the two literal fields in the standard defineMeta layout.
 * Never regenerate scripted files, execute uploaded code or do a global rename. */
function retitle(tree: Tree, game: string, title: string) {
  const source = decoder.decode(tree.get('meta.ts'));
  const literal = /(\bdefineMeta\(\s*\{\s*id\s*:\s*)(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`\n]*`)(\s*,\s*title\s*:\s*)(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(?=\s*[,}])/;
  const updated = source.replace(literal, (_,idField,titleField) =>
    idField + JSON.stringify(game) + titleField + JSON.stringify(title));
  if (updated !== source) tree.set('meta.ts', Buffer.from(updated));
  else {
    // The packager always uses the new draft ID. Preserve custom title expressions.
    const id = /(\bdefineMeta\(\s*\{\s*id\s*:\s*)['"`][a-z][a-z0-9-]*['"`]/;
    tree.set('meta.ts', Buffer.from(source.replace(id, (_,field) => field + JSON.stringify(game))));
  }
  const data = settings(tree);
  if (data) {
    data.project.id = game;
    if (updated !== source) data.project.title = title;
    tree.set('blockyard.studio.json',Buffer.from(JSON.stringify(data,null,2)));
  }
}

/** Authorization is checked again for every copy. All creation goes through the
 * normal draft quotas, isolated build queue and passing-preview requirement. */
export class Remixes {
  constructor(private lib: GameLibrary, private accounts?: Accounts) {}

  private active(r: GameRecord) {
    const release = r.remix;
    return release && r.current === release.version && !PREVIEW_ID.test(r.id) &&
      (r.listed || r.home === 'approved') && r.owners.includes(release.by) &&
      !this.lib.broken(r.id) && this.accounts?.get(release.by) && !this.accounts.banned(release.by) ? release : null;
  }

  private address(site: string, key: RemixKey) {
    const url = new URL('/',site);
    url.searchParams.set('studio','remix');
    url.searchParams.set('from',key.game);
    url.searchParams.set('snapshot',key.snapshot);
    url.searchParams.set('server',this.lib.publicUrl.replace(/^http/,'ws'));
    return url.href;
  }

  private listing(r: GameRecord, site: string): RemixListing | undefined {
    const shared = this.active(r);
    if (!shared) return;
    const meta = r.versions.find((v) => v.version === shared.version)?.meta;
    if (!meta) return;
    const play = new URL('/',site);
    play.searchParams.set('game',r.id);
    play.searchParams.set('server',this.lib.publicUrl.replace(/^http/,'ws'));
    // Use only images hosted as part of the release. No external cover requests.
    const prefix = this.lib.publicUrl + '/g/' + r.id + '/assets/';
    const cover = typeof meta.cover === 'string' && meta.cover.startsWith(prefix) &&
      /^[a-z0-9_. -]+-[a-f0-9]{8}\.(?:jpg|jpeg|png|webp)$/i.test(meta.cover.slice(prefix.length)) ? meta.cover : undefined;
    return {
      game:r.id, version:shared.version, snapshot:shared.snapshot, title:meta.title,
      creator:this.accounts!.get(shared.by)!.name, tagline:meta.tagline ?? '', accent:meta.accent ?? '',
      tags:Array.isArray(meta.tags) ? meta.tags.filter((t) => typeof t === 'string') : [],
      files:shared.files, bytes:shared.bytes, at:shared.at, template:shared.template, cover,
      open:this.address(site,shared), play:play.href, origin:r.origin,
    };
  }

  publicInfo(game: string, site: string) {
    const r = this.lib.record(game);
    if (!r?.current || PREVIEW_ID.test(game) || this.lib.broken(game)) return {};
    return { shared:this.listing(r,site), origin:r.origin };
  }

  browse(site: string, query: { game?: string; search?: string; offset?: number }): RemixPage {
    const search = query.search?.trim().toLowerCase(), offset = query.offset ?? 0;
    const games: RemixListing[] = [];
    const items = this.lib.records().filter((r) => r.remix && (!query.game || query.game === r.id))
      .sort((a,b) => b.remix!.at.localeCompare(a.remix!.at) || a.id.localeCompare(b.id));
    let total = 0, next: number | undefined;
    for (const item of items) {
      const data = this.listing(item,site);
      if (!data || (search && ![data.title,data.creator,data.game,data.tagline,...data.tags].join(' ').toLowerCase().includes(search))) continue;
      if (total++ < offset) continue;
      if (games.length === 12) { next = offset + 12; break; }
      games.push(data);
    }
    return { games, next, terms:remixTerms };
  }

  private read(owner: string, game: string) {
    const r = this.lib.record(game);
    const v = r?.versions.find((v) => v.version === r.current);
    if (PREVIEW_ID.test(game) || !r || !v || !r.owners.includes(owner) || !this.accounts?.get(owner) || this.accounts.banned(owner))
      throw new DraftError('Only game owners can review a hosted release.',403);
    const zip = this.lib.source(game,v.version,owner);
    if (!zip) throw stale();
    const key = { game, version:v.version, snapshot:hash(zip) };
    return { r, v, key, tree:unpack(zip) };
  }

  review(owner: string, game: string, site: string): RemixReview {
    const { r,v,key,tree } = this.read(owner,game);
    const files = Array.from(tree, ([path,data]) => ({path,bytes:data.length})).sort((a,b) => a.path.localeCompare(b.path));
    const enabled = !!r.remix && same(r.remix,key) && !!this.active(r);
    return {
      ...key, title:v.meta.title, files, bytes:files.reduce((n,f) => n+f.bytes,0), terms:remixTerms,
      listed:r.listed || r.home === 'approved', enabled,
      canEnable:v.by === owner && !this.lib.broken(game), open:enabled ? this.address(site,key) : undefined,
    };
  }

  share(owner: string, key: RemixKey, list: boolean, site: string) {
    const { r,v,key:current,tree } = this.read(owner,key.game);
    if (!same(current,key) || this.lib.broken(key.game)) throw stale();
    if (v.by !== owner) throw new DraftError('Only the uploader of this release can allow remixes.',403);
    if (!r.listed && r.home !== 'approved' && !list) throw new DraftError('This game is link-only. Confirm listing in the directory first.');
    const template = coverName(settings(tree)?.project);
    const bytes = Array.from(tree.values()).reduce((n,data) => n+data.byteLength,0);
    if (!this.lib.setRemix(key.game,{...current,by:owner,at:new Date().toISOString(),files:tree.size,bytes,template},list)) throw stale();
    this.lib.note(owner,'allowed remixes of release ' + key.version,key.game);
    return this.listing(r,site)!;
  }

  disable(owner: string, key: RemixKey) {
    const record = this.lib.record(key.game);
    if (!record?.owners.includes(owner)) throw new DraftError('Only game owners can stop sharing.',403);
    if (!record.remix || !same(key,record.remix)) throw stale();
    this.lib.setRemix(record.id,undefined);
    this.lib.note(owner,'stopped allowing new remixes',key.game);
    return { disabled:key.game };
  }

  copy(key: RemixKey, game: string, title?: string) {
    const record = this.lib.record(key.game);
    const enabled = record && this.active(record);
    if (!enabled || !same(key,enabled)) throw stale();
    const { tree,v,key:current } = this.read(enabled.by,key.game);
    if (!same(current,key) || v.by !== enabled.by) throw stale();
    const credit: RemixCredit = { ...current, creator:this.accounts!.get(enabled.by)!.name, title:v.meta.title };
    retitle(tree,game,title ?? v.meta.title.slice(0,36).trim() + ' Remix');
    // Include portable attribution in exports. The platform's own credit is
    // stored separately, so editing or deleting a file cannot change its origin.
    let path = 'blockyard.credit.json';
    for (let n = 2; tree.has(path); n++) path = 'blockyard.credit-' + n + '.json';
    tree.set(path,Buffer.from(JSON.stringify({ original:credit, terms:remixTerms },null,2)));
    return { tree,credit };
  }

  forget(account: string) {
    for (const record of this.lib.records()) {
      if (record.remix?.by === account) this.lib.setRemix(record.id,undefined);
    }
  }
}
