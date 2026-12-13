// The remote editor uses a virtual tree per (account, game). Paths are never paths on the server.
// Only the packager writes files, in its normal disposable build directory.
import { VoxelCopies, type StartVoxelWorker } from './voxel-worker';
import { randomBytes, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { zipSync } from 'fflate';
import { GAME_ID, PREVIEW_ID } from '../package/link';
import { readGameZip, skipped } from '../package/zip';
import { readAssetPacks, renameAssetPack, type AssetPack } from '../api/asset-pack';
import { packSummary } from '../api/asset-guide';
import { components, cuts, families, finishes, readScene } from '../api/scene';
import { readLogic, unusedLogic } from '../api/logic';
import { patchLogic, type LogicEdit } from '../studio/logic/operations';
import {expandPrefabs, prefabKey, type PrefabInstance} from '../api/prefab';
import {editPrefabs, validateLinks,importPrefab,prefabFile,prefabPack,type PrefabEdit} from '../studio/prefabs';
import { handSource, readHands } from '../studio/hand-props';
import { rewardConflict, sceneMeta } from '../studio/scene-meta';
import { readReward } from '../studio/reward';
import { changeWorld, type WorldPatch } from '../studio/world';
import { terrainReport } from './terrain';
import { readLandscape, type Cell } from '../art/landscape/settings';
import { changeIslands, islandPlan, type IslandPatch } from '../studio/isles';
import { changeCourse } from '../studio/course';
import { coursePlan } from '../art/courses/plan';
import { coursePoints, type CoursePatch } from '../art/courses/options';
import { projectFiles, generate, rewardFor, sceneServer, projectFromFiles, modelFile, describe, postbirdIdea, starter, slug, type Template } from '../studio/project';
import { postbirdBay } from '../studio/examples/postbird';
import { postbirdTest } from '../studio/examples/postbird-test';
import type { ErrorLog } from './errors';
import type { GameLibrary, Admit } from './library';
import { changes, DraftHistory } from './history';
import { sourceDiff } from './source-diff';
import type { SavedVersion, VersionDiff } from '../studio/history-model';
import type { TestPlan, TestResponse, TestRef } from '../studio/playtest-model';
import { DraftError } from './draft-error';
import { TestPlans, checkPlan } from './test-plans';
import { mapKey, playtestMap } from './playtest-map';
import { PreviewSessions } from './preview-sessions';
import { StudioChats } from './studio-chat';
import type { ProposedFile, ProposalReview } from '../studio-chat';
import type { PackMarket } from './pack-market';
import type { PackOffer, PackOrigin, PackTicket } from '../market';
import type { Remixes } from './remixes';
import type { RemixCredit, RemixKey } from '../remix';
import { checkCover, coverFile } from '../cover';

export interface EditorAccess {
  /** A short-lived authorization from the standalone asset helper. */
  pack?: { id: string; revision?: string; finish(): void };
  remixes?: Remixes;
  market?: PackMarket;
  analytics?: (game: string) => import('../analytics').CreatorReport;
  account: string;
  publish: boolean;
  site: string;
  /** Recheck authorisation for long-running builds. */
  allowed(): boolean;
  reserve(preview: boolean): Admit;
}

export type Edit =
  | { op: 'write'; path: string; content: string; encoding?: 'utf8' | 'base64'; createOnly?: boolean }
  | { op: 'edit'; path: string; oldText: string; newText: string; replaceAll?: boolean }
  | { op: 'move'; path: string; to: string }
  | { op: 'delete'; path: string };

interface SceneChange {
  reward?: unknown;
  logicEdits?: LogicEdit[];
  objects?: unknown; preview?: boolean; packs?: unknown; hands?: unknown; course?: CoursePatch; logic?: unknown;
  landscape?: WorldPatch; prefabs?: unknown; prefabEdits?: PrefabEdit[];
}

export { DraftError } from './draft-error';

interface Draft {
  account: string;
  game: string;
  preview: string;
  revision: string;
  base: string | null;
  tested: string | null;
  problems: string | null;
}
type Tree = Map<string, Uint8Array>;
const mb = 1024 * 1024;
const nonce = () => randomBytes(12).toString('hex');
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const stamp = (tree: Tree) =>
  [...tree.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([path, body]) => ({ path, bytes: body.length }));

function checked(path: string) {
  if (
    !path ||
    path.length > 220 ||
    /[\\:\x00-\x1f\x7f]/.test(path) ||
    skipped(path) ||
    path
      .split('/')
      .some((part) => !part || part.endsWith('.') || part.trim() !== part || ['__proto__', 'constructor', 'prototype'].includes(part))
  ) {
    throw new DraftError('Use a relative file path with / separators and no hidden or parent directories.');
  }
  return path;
}

function validate(files: Tree) {
  if (files.size > 1000) throw new DraftError('At most 1,000 files per remote project.');
  let size = 0;
  const names = new Set([...files.keys()].map((s) => checked(s).normalize().toLowerCase()));
  if (names.size !== files.size) throw new DraftError('Two paths differ only by case or Unicode normalization.');
  for (const [path, body] of files) {
    size += body.length;
    const parts = path.normalize().toLowerCase().split('/');
    while (parts.length > 1) {
      parts.pop();
      if (names.has(parts.join('/'))) throw new DraftError('A file is also being used as a directory.');
    }
  }
  if (size > 16 * mb) throw new DraftError('Remote projects can contain up to 16 MB of files.');
}

function get(tree: Tree, path: string) {
  const bytes = tree.get(checked(path));
  if (!bytes) throw new DraftError('File not found: ' + path, 404);
  return bytes;
}

function decode(body: Uint8Array) {
  try {
    const value = text.decode(body);
    if (!value.includes('\0')) return value;
  } catch {
    /* binary */
  }
  throw new DraftError('Read this binary file with encoding "base64".');
}

/** Apply a whole request in memory first. A failed operation never commits earlier operations. */
function apply(tree: Tree, edit: Edit) {
  const path = checked(edit.path);
  if (edit.op === 'write') {
    if (edit.createOnly && tree.has(path)) throw new DraftError('File already exists: ' + path, 409);
    const bytes = Buffer.from(edit.content, edit.encoding ?? 'utf8');
    if (edit.encoding === 'base64' && bytes.toString('base64') !== edit.content) throw new DraftError('Expected padded base64.');
    const delta = bytes.length - (tree.get(path)?.length ?? 0);
    tree.set(path, bytes);
    return delta;
  }
  const old = get(tree, path);
  if (edit.op === 'edit') {
    const value = decode(old);
    const at = value.indexOf(edit.oldText);
    if (!edit.oldText || at < 0) throw new DraftError('No exact match in ' + path, 409);
    if (!edit.replaceAll && value.indexOf(edit.oldText, at + 1) !== -1)
      throw new DraftError('More than one match. Include context or set replaceAll.', 409);
    let count = 1;
    if (edit.replaceAll && edit.newText.length > edit.oldText.length) {
      for (let pos = at; (pos = value.indexOf(edit.oldText, pos + edit.oldText.length)) !== -1; ) count++;
    }
    if (value.length + (edit.newText.length - edit.oldText.length) * count > 2 * mb) throw new DraftError('Edited text exceeds 2 MB.');
    const next = edit.replaceAll ? value.replaceAll(edit.oldText, () => edit.newText) : value.replace(edit.oldText, () => edit.newText);
    const bytes = Buffer.from(next);
    tree.set(path, bytes);
    return bytes.length - old.length;
  } else {
    if (edit.op === 'move') {
      if (tree.has(checked(edit.to))) throw new DraftError('Destination already exists: ' + edit.to, 409);
      tree.set(edit.to, old);
    }
    tree.delete(path);
    return edit.op === 'move' ? 0 : -old.length;
  }
}

function editedTree(old: Tree, edits: Edit[]) {
  const tree = new Map(old);
  let size = 0;
  for (const bytes of old.values()) size += bytes.length;
  for (const edit of edits) {
    size += apply(tree, edit);
    if (size > 16 * mb) throw new DraftError('Remote projects can contain up to 16 MB of files.');
  }
  return tree;
}

/** Persistent private sources. A separate, unlisted game holds only the last passing preview build. */
export class Drafts {
  readonly copies: VoxelCopies;
  readonly sessions = new PreviewSessions();
  readonly chats = new StudioChats();
  private readonly db: DatabaseSync;
  private readonly history: DraftHistory;
  private readonly plans: TestPlans;
  private busy = new Map<string, { games: Set<string>; done?: Promise<void> }>();
  /** The most recently edited snapshot only. File contents are immutable between commits. */
  private latest?: { preview: string; revision: string; files: Tree };
  constructor(
    private lib: GameLibrary,
    private errors?: ErrorLog,
    private notify?: (preview: string, state: string | null) => void,
    voxelWorker?: StartVoxelWorker,
  ) {
    this.copies = new VoxelCopies(voxelWorker);
    this.db = new DatabaseSync(lib.editorPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS drafts (
        account TEXT NOT NULL, game TEXT NOT NULL, preview TEXT UNIQUE NOT NULL, revision TEXT NOT NULL,
        base TEXT, tested TEXT, problems TEXT, PRIMARY KEY (account, game)
      );
      CREATE TABLE IF NOT EXISTS asset_packs (
        account TEXT NOT NULL, id TEXT NOT NULL, revision TEXT NOT NULL, pack TEXT NOT NULL, summary TEXT NOT NULL,
        PRIMARY KEY (account, id)
      );
      CREATE TABLE IF NOT EXISTS draft_origins (
        preview TEXT PRIMARY KEY REFERENCES drafts(preview) ON DELETE CASCADE,
        credit TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS collaborators (
        preview TEXT NOT NULL REFERENCES drafts(preview) ON DELETE CASCADE,
        editor TEXT NOT NULL, PRIMARY KEY (preview, editor)
      );
      CREATE TABLE IF NOT EXISTS invites (
        preview TEXT PRIMARY KEY REFERENCES drafts(preview) ON DELETE CASCADE,
        digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS backups (
        preview TEXT NOT NULL REFERENCES drafts(preview) ON DELETE CASCADE,
        path TEXT NOT NULL, content BLOB NOT NULL, PRIMARY KEY (preview, path)
      );
      CREATE TABLE IF NOT EXISTS files (
        preview TEXT NOT NULL REFERENCES drafts(preview) ON DELETE CASCADE,
        path TEXT NOT NULL, content BLOB NOT NULL, PRIMARY KEY (preview, path)
      );
    `);
    this.history = new DraftHistory(this.db);
    this.plans = new TestPlans(this.db);
  }

  close() {
    this.copies.close();
    this.sessions.close();
    this.chats.close();
    this.latest = undefined;
    this.lib.clearPreviewSource();
    this.db.close();
  }

  private lookup(account: string, game: string) {
    return this.db
      .prepare('SELECT * FROM drafts WHERE game = ? AND (account = ? OR preview IN (SELECT preview FROM collaborators WHERE editor = ?))')
      .get(game, account, account) as unknown as Draft | undefined;
  }

  private require(a: EditorAccess, game: string, revision?: string) {
    const d = this.lookup(a.account, game);
    if (!d) throw new DraftError('No remote project. Use create_game or open_game first.', 404);
    if (revision !== undefined && d.revision !== revision)
      throw new DraftError('The project changed. Read it again before editing.', 409, { revision: d.revision });
    return d;
  }

  private tree(d: Draft): Tree {
    if (this.latest?.preview === d.preview && this.latest.revision === d.revision) return this.latest.files;
    const files: Tree = new Map(
      this.db
        .prepare('SELECT path,content FROM files WHERE preview = ?')
        .all(d.preview)
        .map((r) => [r.path as string, r.content as Uint8Array]),
    );
    this.latest = { preview: d.preview, revision: d.revision, files };
    return files;
  }

  /** The editor follows revisions even when a staged change or a failed build doesn't affect play. */
  private state(d: Draft) {
    const game = this.lib.record(d.game);
    return [
      d.revision,
      d.tested === d.revision ? 'built' : d.problems ? 'failed' : 'staged',
      game?.owners.includes(d.account) ? game.current : '',
    ].join('.');
  }

  channel(account: string, game: string) {
    const d = this.lookup(account, game);
    return d && { preview: d.preview, state: this.state(d), revision: d.revision };
  }

  hasFile(preview: string, revision: string, path: string) {
    return !!this.db.prepare('SELECT 1 FROM files JOIN drafts USING(preview) WHERE preview=? AND revision=? AND path=?')
      .get(preview, revision, path);
  }

  export(account: string, game: string, revision: string) {
    const d = this.lookup(account, game);
    return d?.revision === revision ? zipSync(Object.fromEntries(this.tree(d)), { level: 1 }) : null;
  }

  private link(site: string, game: string, kind: 'game' | 'studio' = 'game') {
    const url = new URL('/', site);
    url.searchParams.set(kind, game);
    url.searchParams.set('server', this.lib.publicUrl.replace(/^http/, 'ws'));
    return url.href;
  }

  private status(a: EditorAccess, d: Draft) {
    const version = this.lib.record(d.preview)?.current ?? null;
    const playable = !!version && !this.lib.broken(d.preview);
    const ready = playable && d.tested === d.revision;
    return {
      game: d.game,
      origin: this.origin(d.preview),
      revision: d.revision,
      previewId: d.preview,
      state: this.state(d),
      version,
      play: playable ? this.link(a.site, d.preview) : null,
      studio: this.link(a.site, d.preview, 'studio'),
      hosting: playable ? (ready ? 'live' : 'last_good_build') : 'offline',
      ready,
      captureConnected: this.sessions.connected(a.account, d.preview),
      problems: d.problems ? (JSON.parse(d.problems) as string[]) : [],
      published: this.lib.record(d.game)?.owners.includes(a.account) ? this.lib.record(d.game)?.current : null,
      ai: !!process.env.AI_GATEWAY_API_KEY && process.env.BLOCKYARD_STUDIO_AI === '1',
      owner: d.account === a.account,
      collaborators: Number(this.db.prepare('SELECT count(*) AS n FROM collaborators WHERE preview=?').get(d.preview)?.n),
      canRestore: !!this.db.prepare('SELECT 1 FROM backups WHERE preview=? LIMIT 1').get(d.preview),
      canPublish: a.publish && d.account === a.account,
    };
  }

  list(a: EditorAccess) {
    const mine = this.db
      .prepare('SELECT * FROM drafts WHERE account = ? OR preview IN (SELECT preview FROM collaborators WHERE editor = ?) ORDER BY game')
      .all(a.account, a.account) as unknown as Draft[];
    return {
      projects: mine.map((d) => this.status(a, d)),
      hosted: this.lib
        .records()
        .filter((r) => !PREVIEW_ID.test(r.id) && r.owners.includes(a.account) && r.current)
        .map((r) => ({ game: r.id, version: r.current, play: this.link(a.site, r.id) })),
      templates: ['hunt', 'jumps', 'sprint', 'rover', 'isles', 'world', 'postbird'],
      canPublish: a.publish,
    };
  }

  inspect(a: EditorAccess, game: string) {
    const d = this.require(a, game);
    const status = this.status(a, d);
    const issues =
      this.errors
        ?.issues({ game: d.preview, own: true, limit: 10 })
        .filter((i) => i.version === status.version)
        .map(({ message, stack, count }) => ({ message, stack, count })) ?? [];
    const files = this.db.prepare('SELECT path, length(content) AS bytes FROM files WHERE preview = ? ORDER BY path').all(d.preview);
    return { ...status, issues, files };
  }

  private owner(a: EditorAccess, game: string, revision?: string) {
    const d = this.require(a, game, revision);
    if (d.account !== a.account) throw new DraftError('Only the owner can access draft history.', 403);
    return d;
  }

  versions(a: EditorAccess, game: string) {
    return this.history.list(this.owner(a, game));
  }

  private snapshot(d: Draft, version: string) {
    const files = this.history.snapshot(d, this.tree(d), version);
    if (!files) throw new DraftError('This saved version is unavailable. Refresh the version list.', 404);
    return files;
  }

  compare(a: EditorAccess, game: string, revision: string, version: string, path?: string): VersionDiff {
    const d = this.owner(a, game, revision);
    const previous = this.snapshot(d, version);
    const current = this.tree(d);
    const files = changes(previous, current);
    if (!path) return { revision, version, files };
    if (!previous.has(checked(path)) && !current.has(path)) throw new DraftError('File not found.', 404);
    return { revision, version, files, file: sourceDiff(path, previous.get(path), current.get(path)) };
  }

  restoreVersion(a: EditorAccess, game: string, revision: string, version: string, preview: boolean, path?: string) {
    return this.exclusive(a, game, async () => {
      const d = this.owner(a, game, revision);
      const old = this.tree(d);
      const previous = this.snapshot(d, version);
      const next = path ? new Map(old).set(path, get(previous, path)) : previous;
      if (!changes(old, next).length) return { ...this.status(a, d), files: stamp(old), summary: 'No changes.' };
      this.commit(d, old, next, 'restore', a);
      return this.finish(a, d, next, preview);
    });
  }

  read(a: EditorAccess, game: string, path: string, encoding: 'utf8' | 'base64', offset: number, limit: number, version?: string) {
    const d = version ? this.owner(a, game) : this.require(a, game);
    const bytes = version ? get(this.snapshot(d, version), path) :
      this.db.prepare('SELECT content FROM files WHERE preview = ? AND path = ?').get(d.preview, checked(path))?.content as Uint8Array | undefined;
    if (!bytes) throw new DraftError('File not found: ' + path, 404);
    const value = encoding === 'base64' ? Buffer.from(bytes).toString('base64') : decode(bytes);
    const content = value.slice(offset, offset + limit);
    return {
      game,
      path,
      revision: d.revision,
      ...(version && { version }),
      encoding,
      content,
      next: offset + content.length < value.length ? offset + content.length : null,
    };
  }

  search(a: EditorAccess, game: string, query: string) {
    const d = this.require(a, game);
    const matches: { path: string; line: number; text: string }[] = [];
    for (const [path, bytes] of this.tree(d)) {
      if (bytes.length > 2 * mb) continue;
      let value: string;
      try {
        value = decode(bytes);
      } catch {
        continue;
      }
      const lines = value.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const at = lines[i].indexOf(query);
        if (at < 0) continue;
        matches.push({ path, line: i + 1, text: lines[i].slice(Math.max(0, at - 120), at + 300) });
        if (matches.length === 80) return { revision: d.revision, matches, truncated: true };
      }
    }
    return { revision: d.revision, matches, truncated: false };
  }

  private origin(preview: string): RemixCredit | undefined {
    const saved = this.db.prepare('SELECT credit FROM draft_origins WHERE preview=?').get(preview);
    return saved ? JSON.parse(String(saved.credit)) : undefined;
  }

  private commit(d: Draft, old: Tree, tree: Tree, action: SavedVersion['action'], a: EditorAccess, credit?: RemixCredit, preset?: 'postbird') {
    validate(tree);
    const fresh = action === 'create' || action === 'import';
    const revision = fresh ? d.revision : nonce();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (fresh) {
        this.db
          .prepare('INSERT INTO drafts(account,game,preview,revision,base) VALUES (?,?,?,?,?)')
          .run(d.account, d.game, d.preview, d.revision, d.base);
        if (credit) this.db.prepare('INSERT INTO draft_origins VALUES (?,?)').run(d.preview,JSON.stringify(credit));
        if (preset === 'postbird') this.plans.save(d.preview, 'Hatchday delivery', postbirdTest);
      } else {
        const result = this.db
          .prepare('UPDATE drafts SET revision = ?, problems = NULL WHERE preview = ? AND revision = ?')
          .run(revision, d.preview, d.revision);
        if (!result.changes) throw new DraftError('The project changed. Read it again.', 409);
      }
      this.history.record(d.preview, fresh ? null : d, old, tree, {
        revision, createdAt: Date.now(), author: a.account === d.account ? 'owner' : 'collaborator', action,
      });
      const drop = this.db.prepare('DELETE FROM files WHERE preview = ? AND path = ?');
      const put = this.db.prepare('INSERT OR REPLACE INTO files VALUES (?, ?, ?)');
      for (const name of old.keys()) if (!tree.has(name)) drop.run(d.preview, name);
      for (const [name, value] of tree) if (old.get(name) !== value) put.run(d.preview, name, value);
      this.db.exec('COMMIT');
      d.revision = revision;
      d.problems = null;
      this.latest = { preview: d.preview, revision: d.revision, files: tree };
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private async exclusive<T>(a: EditorAccess, game: string, run: () => Promise<T>) {
    const owner = this.lookup(a.account, game)?.account ?? a.account;
    // A browser and a local assistant can work on separate projects. Keep just one
    // build per owner, with a bounded backlog. Never queue edits to the same draft.
    const queue = this.busy.get(owner) ?? { games: new Set<string>() };
    if (queue.games.has(game)) throw new DraftError('This draft is being edited or built. Read the latest revision when it finishes.', 409);
    if (queue.games.size >= 3) throw new DraftError('Two other projects are waiting for a build. Retry after the current build.', 409);
    queue.games.add(game);
    const previous = queue.done;
    let release!: () => void;
    queue.done = new Promise<void>((resolve) => { release = resolve; });
    this.busy.set(owner, queue);
    try {
      if (previous) await previous;
      if (!a.allowed()) throw new DraftError('Editing access expired.', 403);
      if ((this.lookup(a.account, game)?.account ?? a.account) !== owner)
        throw new DraftError('Project access changed. Reopen the project to continue.', 409);
      const before = this.channel(a.account, game);
      try {
        return await run();
      } finally {
        const after = this.channel(a.account, game);
        if (before && before.state !== after?.state) this.notify?.(before.preview, after?.state ?? null);
      }
    } finally {
      queue.games.delete(game);
      if (!queue.games.size) this.busy.delete(owner);
      release();
    }
  }

  /** Pick an available ID only for a new draft that didn't request a specific one. */
  suggestId(a: EditorAccess, title: string) {
    const base = slug(title);
    for (let n = 1; n <= 100; n++) {
      const suffix = n === 1 ? '' : '-' + n;
      const id = base.slice(0, 32 - suffix.length).replace(/-+$/, '') + suffix;
      if (!this.lib.unavailable(id) && !this.lookup(a.account, id)) return id;
    }
    return 'game-' + nonce();
  }

  create(
    a: EditorAccess,
    game: string,
    preview: boolean,
    options?: { template?: Template | 'postbird'; title?: string; idea?: string; islands?: IslandPatch; landscape?:WorldPatch; course?:CoursePatch; objects?:unknown; logic?:unknown; prefabs?:unknown; files?: Record<string, string> } |
      { remix: RemixKey; title?: string },
  ) {
    return this.exclusive(a, game, async () => {
      if (!GAME_ID.test(game) || PREVIEW_ID.test(game))
        throw new DraftError('Choose a game ID with 2–32 lowercase letters, digits and dashes, starting with a letter.');
      if (this.lookup(a.account, game)) throw new DraftError('A draft already exists. Use list_files to resume it.', 409);
      const count = this.db.prepare('SELECT COUNT(*) AS total FROM drafts WHERE account = ?').get(a.account);
      if (Number(count?.total) >= 10) throw new DraftError('You have 10 drafts. Remove one before starting another.');
      const d: Draft = {
        game,
        account: a.account,
        preview: 'live-' + nonce(),
        revision: nonce(),
        base: null,
        tested: null,
        problems: null,
      };
      let tree: Tree;
      let credit: RemixCredit | undefined;
      if (options && this.lib.unavailable(game))
        throw new DraftError('ID unavailable. Choose another or use open_game to edit your own hosted game.', 409);
      if (options && 'remix' in options) {
        ({tree,credit} = this.remixes(a).copy(options.remix,game,options.title));
      } else if (options) {
        if (!options.template && !options.files && !options.course && !options.landscape && !options.islands &&
            !options.objects && !options.prefabs && !options.logic && postbirdIdea(options.idea ?? ''))
          options = { ...options, template: 'postbird' };
        if (options.islands && (options.files || options.template && options.template !== 'isles'))
          throw new DraftError('Choose islands with the isles template and omit files.');
        if (options.template === 'postbird' && options.course)
          throw new DraftError('Use postbird on its own. Edit the world with configure_terrain and the story with set_logic.');
        if (options.landscape && (options.files || options.course || options.islands || options.template && options.template!=='world' && options.template!=='postbird'))
          throw new DraftError('Choose landscape with the world template and omit files, course and islands.');
        const p = options.template === 'postbird'
          ? (options.files ? starter('world') : postbirdBay())
          : starter(options.landscape ? 'world' : options.islands ? 'isles' : options.template);
        let project = options.idea ? (describe(p, options.idea, options.template === 'postbird' ? 'world' : undefined) ?? p) : p;
        if (options.landscape) {
          try { project = changeWorld(project.template === 'world' ? project : p,options.landscape); }
          catch(e){throw new DraftError((e as Error).message);}
        }
        if (options.islands) {
          try {
            project = changeIslands(project.template === 'isles' ? project : p, options.islands);
          } catch (e) {
            throw new DraftError((e as Error).message);
          }
        }
        if (options.course) {
          if (options.files || options.islands) throw new DraftError('Use course with a short course template and omit files and islands.');
          try {
            project = changeCourse(project, options.course);
          } catch (e) {
            throw new DraftError((e as Error).message);
          }
        }
        if (options.objects !== undefined || options.logic !== undefined || options.prefabs!==undefined) {
          if (options.files) throw new DraftError('Choose a template for scene objects and logic and omit files.');
          try {
            if (options.objects !== undefined) project.scene = readScene(options.objects,project.packs);
            if(options.prefabs!==undefined){
              const expanded=expandPrefabs(options.prefabs,project.packs);
              project.prefabs=expanded.book;
              project.scene=readScene([...project.scene,...expanded.objects],project.packs);
            }
            if (options.logic !== undefined) project.logic = readLogic(options.logic,project.scene,project.packs ?? []);
            if(project.prefabs)validateLinks(project);
          } catch (e) {
            throw new DraftError((e as Error).message);
          }
        }
        const files = options.files ?? projectFiles({ ...project, id: game, title: options.title ?? project.title });
        tree = new Map(Object.entries(files).map(([key, value]) => [checked(key), Buffer.from(value, key === coverFile || modelFile.test(key) ? 'base64' : 'utf8')]));
      } else {
        const current = this.lib.record(game)?.current;
        const source = current && this.lib.source(game, current, a.account);
        if (!source) throw new DraftError('No hosted game with this ID owned by your account.', 404);
        d.base = sha(source);
        credit = this.lib.record(game)?.origin;
        const { files, root } = readGameZip(source);
        const prefix = root ? root + '/' : '';
        tree = new Map([...files].filter(([name]) => name.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value]));
      }
      if (!a.allowed()) throw new DraftError('Editing access expired.', 403);
      const preset = options && 'template' in options && options.template === 'postbird' ? 'postbird' : undefined;
      this.commit(d, new Map(), tree, credit || !options ? 'import' : 'create', a, credit, preset);
      return this.finish(a, d, tree, preview);
    });
  }

  invite(a: EditorAccess, game: string, revision: string, revoke: boolean) {
    const d = this.require(a, game, revision);
    if (d.account !== a.account) throw new DraftError('Only the owner can manage editors.', 403);
    if (this.busy.has(a.account)) throw new DraftError('Wait for the build to finish.', 409);
    if (revoke) {
      this.sessions.close(d.preview);
      this.chats.close(d.preview);
      this.db.prepare('DELETE FROM collaborators WHERE preview=?').run(d.preview);
      this.db.prepare('DELETE FROM invites WHERE preview=?').run(d.preview);
      this.notify?.(d.preview, null);
      return { revoked: true };
    }
    const code = randomBytes(24).toString('hex');
    const expires = Date.now() + 15 * 60 * 1000;
    this.db.prepare('INSERT OR REPLACE INTO invites VALUES (?,?,?)').run(d.preview, sha(Buffer.from(code)), expires);
    return { code, expires };
  }

  join(a: EditorAccess, code: string) {
    const d = this.db
      .prepare('SELECT drafts.* FROM invites JOIN drafts USING(preview) WHERE digest=? AND expires>?')
      .get(sha(Buffer.from(code)), Date.now()) as unknown as Draft | undefined;
    if (!d) throw new DraftError('Invalid or expired invitation.', 404);
    if (this.lookup(a.account, d.game)) throw new DraftError('This game ID is already in your projects.', 409);
    if (this.list(a).projects.length >= 20 || this.status(a, d).collaborators >= 8) throw new DraftError('Editor limit reached.');
    this.db.prepare('INSERT INTO collaborators VALUES (?,?)').run(d.preview, a.account);
    this.db.prepare('DELETE FROM invites WHERE preview=?').run(d.preview);
    return this.inspect(a, d.game);
  }

  market(a: EditorAccess) {
    if (!a.market || !a.allowed()) throw new DraftError('Marketplace unavailable.', 403);
    return { shop: a.market, library: this.lib };
  }

  remixes(a: EditorAccess, publish = false) {
    if (!a.remixes || !a.allowed() || (publish && !a.publish)) throw new DraftError('Remix access unavailable.',403);
    return a.remixes;
  }

  publishPack(a: EditorAccess, id: string, revision: string, offer: PackOffer) {
    if (!a.publish) throw new DraftError('Publishing access required.', 403);
    const { shop, library } = this.market(a);
    const { pack, origin } = this.readPack(a, id, revision);
    if (origin) throw new DraftError('A marketplace copy cannot be listed as your own pack.');
    return shop.publish(a.account, pack, offer, library);
  }

  copyPack(a: EditorAccess, ticket: PackTicket, alias?: string) {
    const { shop, library } = this.market(a);
    shop.acquire(a.account, ticket, library);
    const { pack, origin } = shop.copy(a.account, ticket, library);
    const key = alias ?? pack.id;
    const existing = this.db.prepare('SELECT revision,summary FROM asset_packs WHERE account=? AND id=?').get(a.account,key);
    if (existing) {
      const info = JSON.parse(String(existing.summary));
      if (info.origin?.version === ticket.version && info.origin?.listing === ticket.listing)
        return { ...info, packRevision: existing.revision, existing: true };
      throw new DraftError('A private pack already uses this ID. Choose another saveAs ID. No pack was replaced.',409);
    }
    return this.savePack(a, renameAssetPack(pack,key), undefined, origin);
  }

  listPacks(a: EditorAccess) {
    const rows = this.db.prepare('SELECT summary,revision FROM asset_packs WHERE account=? ORDER BY id').all(a.account);
    return { packs: rows.map((r) => ({ ...JSON.parse(String(r.summary)), packRevision: r.revision })) };
  }

  savePrefabPack(a:EditorAccess,game:string,revision:string,prefab:string,id:string,name?:string,previous?:string){
    this.require(a,game,revision);
    const current=this.scene(a,game,true,false,true);
    let pack: AssetPack;
    try{
      pack=prefabPack({scene:current.objects,packs:current.packs,logic:current.logic,prefabs:current.prefabs},prefab,id,name);
    }catch(e){throw new DraftError((e as Error).message);}
    return this.savePack(a,pack,previous);
  }

  readPack(a: EditorAccess, id: string, revision?: string) {
    if (a.pack) {
      if (!a.pack.revision || a.pack.id !== id || (revision && revision !== a.pack.revision))
        throw new DraftError('Only the approved pack revision can be read.', 403);
      revision = a.pack.revision;
    }
    const row = this.db.prepare('SELECT revision,pack,summary FROM asset_packs WHERE account=? AND id=?').get(a.account, id);
    if (!row) throw new DraftError('No such pack in your library.', 404);
    if (revision !== undefined && revision !== row.revision) throw new DraftError('Pack changed. Call read_asset_pack first.', 409);
    return { pack: JSON.parse(String(row.pack)) as AssetPack, packRevision: String(row.revision),
      origin: JSON.parse(String(row.summary)).origin as PackOrigin | undefined };
  }

  savePack(a: EditorAccess, pack: AssetPack, revision?: string, origin?: PackOrigin) {
    if (a.pack && (a.pack.id !== pack.id || a.pack.revision !== revision || !a.allowed()))
      throw new DraftError('This upload does not match the approved pack and revision.', 403);
    if (revision) {
      const old = this.db.prepare('SELECT summary FROM asset_packs WHERE account=? AND id=? AND revision=?').get(a.account,pack.id,revision);
      if (old) {
        const prior = JSON.parse(String(old.summary)).origin;
        if (prior) origin = { ...prior, edited: true };
      }
    }
    const packRevision = nonce(), summary = { ...packSummary(pack), ...(origin ? { origin } : {}) };
    const data = [packRevision, JSON.stringify(pack), JSON.stringify(summary), a.account, pack.id];
    if (revision) {
      const updated = this.db.prepare('UPDATE asset_packs SET revision=?,pack=?,summary=? WHERE account=? AND id=? AND revision=?')
        .run(...data, revision);
      if (!updated.changes) throw new DraftError('Pack changed or removed. Call read_asset_pack first.', 409);
    } else {
      const inserted = this.db.prepare(`INSERT OR IGNORE INTO asset_packs (revision,pack,summary,account,id)
        SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM asset_packs WHERE account=?) < 32`).run(...data, a.account);
      if (!inserted.changes) throw new DraftError('Pack ID taken or library full (32 packs). List packs before replacing one with its latest packRevision.', 409);
    }
    a.pack?.finish();
    return { ...summary, packRevision };
  }

  deletePack(a: EditorAccess, id: string, revision: string) {
    const result = this.db.prepare('DELETE FROM asset_packs WHERE account=? AND id=? AND revision=?').run(a.account, id, revision);
    if (!result.changes) throw new DraftError('Pack changed or removed. Call read_asset_pack first.', 409);
    return { removed: id };
  }

  /** A draft pins its own copy. Updating the library will never rewrite a collaborator's game. */
  installPack(a: EditorAccess, game: string, revision: string, preview: boolean, pack: AssetPack,
    place: { id: string; asset: string; x: number; y: number; z: number; yaw?: number; scale?: number; finish?: string }[],
    instances: (Pick<PrefabInstance,'id'|'prefab'|'x'|'y'|'z'> & Partial<PrefabInstance>)[] = []) {
    const current = this.scene(a, game, true);
    const packs = [...(current.packs ?? []).filter((p) => p.id !== pack.id), pack];
    const objects = place.map(({ id, asset, x, y, z, finish, yaw = 0, scale = 1 }) => {
      const model = pack.models?.some((m) => m.id === asset);
      if (!model && !pack.assets.some((v) => v.id === asset)) throw new DraftError('Unknown asset in ' + pack.id + ': ' + asset);
      if (model && finish) throw new DraftError('An original GLB uses its own materials. Omit finish.');
      const key = pack.id + '/' + asset + (model ? '' : ' ' + (finish ?? pack.finish));
      return { id, asset: key, x, y, z, yaw, scale, components: [{ type: 'Decoration', value: 1 }] };
    });
    const edits:PrefabEdit[]=[];
    for(const prefab of new Set(instances.map(i=>i.prefab))) edits.push({op:'import',pack:pack.id,prefab});
    for(const item of instances) edits.push({op:'place',instance:{...item,prefab:prefabKey(pack.id,item.prefab)}});
    return this.setScene(a, game, revision, {objects:[...current.objects, ...objects], packs, preview,prefabEdits:edits.length?edits:undefined});
  }

  terrain(a:EditorAccess,game:string,points:Cell[],image:boolean,proposal?:WorldPatch){
    const scene=this.scene(a,game,!!proposal,true);
    if(scene.settings.template!=='world')throw new DraftError('Choose an Open world project to inspect terrain.');
    try{
      const base={...starter('world'),...scene.settings,scene:scene.objects,packs:scene.packs};
      const p=proposal?changeWorld(base,proposal):base;
      return {revision:scene.revision,editable:scene.editable&&scene.terrainEditable,proposed:!!proposal,
        ...terrainReport(readLandscape(p.landscape),p.theme,p.scene,points,image)};
    }catch(e){throw new DraftError((e as Error).message);}
  }

  copyPrefab(a:EditorAccess,game:string,revision:string,from:string,sourceRevision:string,id:string,preview:boolean){
    this.require(a,game,revision);
    this.require(a,from,sourceRevision);
    if(game===from)throw new DraftError('Choose two different drafts.');
    const extract=(name:string)=>{
      const {objects,logic,prefabs,packs}=this.scene(a,name,true,false,true);
      return {scene:objects,logic,prefabs,packs};
    };
    let project;
    try{
      project=importPrefab(extract(game),prefabFile(extract(from),id));
    }catch(e){
      if(e instanceof DraftError)throw e;
      throw new DraftError((e as Error).message);
    }
    return this.setScene(a,game,revision,{objects:project.scene,packs:project.packs,prefabs:project.prefabs,preview});
  }

  private studioProject(a: EditorAccess, game: string, revision?: string) {
    const d = this.require(a, game, revision);
    const files = this.tree(d);
    const raw = files.get('blockyard.studio.json');
    let p;
    try {
      if (raw) p = projectFromFiles(decode(raw), (path) => files.get(path));
    } catch {
      /* handled below */
    }
    if (!p) throw new DraftError('This draft has no valid Studio project.');
    return { d, files, p };
  }

  previewReward(a: EditorAccess, game: string, proposed?: unknown) {
    const {d,p}=this.studioProject(a,game);
    try {
      const reward=proposed === undefined ? p.reward : readReward(proposed,p.packs??[]);
      return {revision:d.revision, reward, cosmetic:rewardFor({...p,reward}), uniform:p.uniform};
    } catch(e) {
      throw new DraftError((e as Error).message);
    }
  }

  scene(a: EditorAccess, game: string, includePacks = false, includeTerrain = false, includePrefabs=false) {
    const {d,files,p}=this.studioProject(a,game);
    const server = files.get('server.ts');
    const generated = generate(p);
    const original = generated['server.ts'];
    const editable = !!server && sceneServer(original, decode(server), original) !== undefined;
    const links=p.prefabs?validateLinks(p):undefined;
    return {
      revision: d.revision,
      editable,
      title:p.title,
      settings: { template: p.template, uniform:p.uniform, outfitName:p.outfitName, alternatives:p.alternatives, testPreset:p.testPreset, ...(includeTerrain&&p.template==='world'?{landscape:p.landscape}:{}), theme: p.theme, count: p.count, rewardArt:p.rewardArt, courseVersion:p.courseVersion, course:p.course, ...(p.islands ? { islands: p.islands } : {}) },
      ...(p.template==='world'?{
        terrainEditable:!!files.get('shared.ts')&&decode(files.get('shared.ts')!)===generated['shared.ts'],
        terrain:{preset:p.landscape?.preset,seed:p.landscape?.seed,spawn:p.landscape?.spawn,brushes:'read_terrain and configure_terrain'},
      }:{}),
      ...(p.template !== 'isles' && p.template!=='world' && p.courseVersion===2 ? {
        courseEditable: !!files.get('shared.ts') && decode(files.get('shared.ts')!)===generated['shared.ts'],
        points: coursePoints(coursePlan(p.template,p.count,p.theme,p.course).points),
      } : {}),
      ...(p.template === 'isles' ? { route: islandPlan(p).islands } : {}),
      objects: p.scene,
      ...(links?{
        prefabSummaries:links.book.definitions.map(d=>({id:d.id,name:d.name,parts:d.parts.length})),
        instances:links.groups.map(g=>({...g.instance,objects:g.objects.map(o=>o.id),events:g.nodes.length})),
        ...(includePrefabs?{prefabs:links.book}:{}),
      }:{}),
      logic: p.logic ?? {nodes:[]},
      disconnected: p.logic ? unusedLogic(p.logic) : [],
      hands: p.hands ?? [],
      reward: p.reward,
      packSummaries: (p.packs ?? []).map(packSummary),
      ...(includePacks ? { packs: p.packs ?? [] } : {}),
      families,
      cuts,
      finishes: Object.keys(finishes),
      components,
    };
  }

  configureIslands(a: EditorAccess, game: string, revision: string, patch: IslandPatch, preview: boolean) {
    const d = this.require(a, game, revision);
    const tree = this.tree(d);
    const raw = tree.get('blockyard.studio.json');
    let original, updated;
    try {
      if (raw) original = projectFromFiles(decode(raw), path => tree.get(path));
      if (!original || original.template !== 'isles') throw Error('Choose an Island Voyage project.');
      updated = changeIslands(original, patch);
    } catch (e) {
      throw new DraftError((e as Error).message);
    }
    const before = generate(original), after = projectFiles({ ...updated, edits: {} });
    const manual = tree.get('server.ts'), shared = tree.get('shared.ts');
    const rules = manual && sceneServer(before['server.ts'], decode(manual), after['server.ts']);
    if (rules === undefined || !shared || decode(shared) !== before['shared.ts'])
      throw new DraftError('Custom map or setup detected. Use read_file and edit_file to preserve those edits.', 409);
    return this.change(a, game, revision, [
      { op: 'write', path: 'blockyard.studio.json', content: after['blockyard.studio.json'] },
      { op: 'write', path: 'shared.ts', content: after['shared.ts'] },
      { op: 'write', path: 'server.ts', content: rules },
    ], preview);
  }

  setScene(a: EditorAccess, game: string, revision: string, change: SceneChange) {
    return this.change(a, game, revision, this.sceneEdits(a, game, revision, change), change.preview ?? true);
  }

  sceneEdits(a: EditorAccess, game: string, revision: string, change: SceneChange): Edit[] {
    const {objects, packs, hands, course, logic, landscape}=change;
    const {files: tree, p: project}=this.studioProject(a,game,revision);
    const server=tree.get('server.ts');
    if (!server) throw new DraftError('This draft has no server.ts.');
    let p=project;
    const baseline = projectFiles({ ...p, edits: {} });
    const original = baseline['server.ts'];
    try {
      if (course) p=changeCourse(p,course);
      if (landscape) p=changeWorld(p,objects===undefined?landscape:{...landscape,follow:false});
      if (packs !== undefined) p.packs = readAssetPacks(packs);
      p.scene = readScene(objects === undefined ? p.scene : objects, p.packs);
      if(change.prefabs!==undefined){
        const {book}=expandPrefabs(change.prefabs,p.packs);
        if(book.definitions.length)p.prefabs=book;
        else delete p.prefabs;
      }
      if (logic !== undefined && change.logicEdits) throw Error('Use logicEdits for individual changes or logic for a full replacement.');
      if(logic!==undefined||p.logic||change.logicEdits){
        const raw = change.logicEdits ? patchLogic(p.logic, change.logicEdits) : logic === undefined ? p.logic : logic;
        const graph=readLogic(raw,p.scene,p.packs ?? []);
        if(graph.nodes.length||graph.panels?.length)p.logic=graph;
        else delete p.logic;
      }
      if(change.prefabEdits)p=editPrefabs(p,change.prefabEdits);
      if(p.prefabs)validateLinks(p);
      const attachments = readHands(hands === undefined ? p.hands ?? [] : hands, p.packs ?? []);
      p.reward = readReward(change.reward === undefined ? p.reward : change.reward, p.packs ?? []);
      if (attachments.length) p.hands = attachments;
      else delete p.hands;
    } catch (e) {
      throw new DraftError((e as Error).message);
    }
    const files = projectFiles({ ...p, edits: {} });
    const assets: Edit[] = [];
    if (files['shared.ts']!==baseline['shared.ts']) {
      const shared=tree.get('shared.ts');
      if (!shared||decode(shared)!==baseline['shared.ts']) throw new DraftError('Custom shared.ts detected. Edit the map in source to preserve your changes.',409);
      assets.push({op:'write',path:'shared.ts',content:files['shared.ts']});
    }
    for (const path of Object.keys(baseline)) {
      if (modelFile.test(path) && !Object.hasOwn(files, path)) assets.push({ op: 'delete', path });
    }
    for (const [path, content] of Object.entries(files)) {
      if (!modelFile.test(path) || baseline[path] === content) continue;
      assets.push({ op: 'write', path, content, encoding: 'base64', createOnly: !Object.hasOwn(baseline, path) });
    }
    const meta = tree.get('meta.ts');
    if (files['meta.ts'] !== baseline['meta.ts']) {
      const current = meta && decode(meta);
      const updated = current && sceneMeta(baseline['meta.ts'], current, files['meta.ts']);
      if (!updated) throw new DraftError(rewardConflict, 409);
      if (updated !== current) assets.push({ op: 'write', path: 'meta.ts', content: updated });
    }
    const client = tree.get('client.ts');
    const refreshClient = files['client.ts'] !== baseline['client.ts'];
    if (refreshClient) {
      const fitted = client && handSource(baseline['client.ts'], decode(client), files['client.ts']);
      if (fitted === undefined) throw new DraftError('Custom hand setup in client.ts. Fit props in the source or restore the generated hand kit.', 409);
      assets.push({ op: 'write', path: 'client.ts', content: fitted });
    }
    const merged = original === files['server.ts'] ? decode(server) : sceneServer(original, decode(server), files['server.ts']);
    if (merged === undefined) throw new DraftError('Manual edits outside the live rule block. Edit the source directly.', 409);
    return [
      ...assets,
      { op: 'write', path: 'blockyard.studio.json', content: files['blockyard.studio.json'] },
      ...(merged !== decode(server) ? [{ op: 'write' as const, path: 'server.ts', content: merged }] : []),
    ];
  }

  checkpoint(a: EditorAccess, game: string, revision: string) {
    const d = this.require(a, game, revision);
    if (a.account !== d.account) throw new DraftError('Only the owner can checkpoint.', 403);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM backups WHERE preview=?').run(d.preview);
      this.db.prepare('INSERT INTO backups SELECT * FROM files WHERE preview=?').run(d.preview);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return { revision };
  }

  restoreBackup(a: EditorAccess, game: string, revision: string) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      if (d.account !== a.account) throw new DraftError('Only the owner can restore.', 403);
      const next: Tree = new Map(
        this.db
          .prepare('SELECT path,content FROM backups WHERE preview=?')
          .all(d.preview)
          .map((r) => [String(r.path), r.content as Uint8Array]),
      );
      if (!next.size) throw new DraftError('No checkpoint to restore.');
      this.commit(d, this.tree(d), next, 'checkpoint', a);
      return this.finish(a, d, next, true);
    });
  }

  // Keep only the final, reviewable files in memory. Intermediate operations
  // cannot be replayed at approval and large or binary assets stay out of chat.
  proposal(a: EditorAccess, game: string, revision: string, edits: Edit[], test: TestPlan|TestRef, current: () => boolean) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      const saved='steps' in test?undefined:this.plans.read(d.preview,test);
      const plan='steps' in test?test:saved!.plan;
      checkPlan(plan);
      const old = this.tree(d);
      const next = editedTree(old, edits);
      validate(next);
      const files = changes(old, next);
      if (!files.length) throw new DraftError('The proposed edit would not change any files.');
      const size = files.reduce((sum, f) => sum + (f.before ?? 0) + (f.after ?? 0), 0);
      if (files.length > 24 || size > 512 * 1024)
        throw new DraftError('Propose at most 24 text files and 512 KB including the originals.');
      let proposed: ProposedFile[];
      try {
        proposed = files.map(({ path }) => ({
          path, before: old.has(path) ? decode(old.get(path)!) : null, after: next.has(path) ? decode(next.get(path)!) : null,
        }));
      } catch {
        throw new DraftError('Only text files can be proposed for review.');
      }
      const allowed = () => current() && a.allowed() && this.lookup(a.account, game)?.revision === revision;
      a.reserve(true);
      const trial = await this.lib.testProposal(next, d.preview, plan, allowed);
      if (!trial || !allowed()) throw new DraftError('The proposal or editing session changed.', 409);
      const { report } = trial;
      if (!trial.ok || !report?.passed) throw new DraftError('Proposal failed. Fix the issues and try again on this request.', 400, {
        summary: trial.summary, problems: trial.errors.slice(0, 10).map(e => e.slice(0, 1600)), checks: report?.checks,
      });
      const { seed, ticks, checks } = report;
      const distances = report.frames.at(-1)!.players.map(p => p.distance);
      return { files: proposed, test: { seed, ticks, checks, distances,
        ...(saved && {savedTest:{id:saved.id,testRevision:saved.testRevision,title:saved.title}}),
      } };
    });
  }

  private pendingProposal(a: EditorAccess, game: string, revision: string, session: string, request: string) {
    const d = this.require(a, game, revision);
    const proposal = this.chats.review(a.account, d.preview, session, request);
    if (!proposal || proposal.revision !== revision) throw new DraftError('This proposal is no longer available.', 409);
    if(proposal.savedTest)this.plans.read(d.preview,proposal.savedTest);
    return { draft: d, files: proposal.files };
  }

  reviewProposal(a: EditorAccess, game: string, revision: string, session: string, request: string): ProposalReview {
    const { files } = this.pendingProposal(a, game, revision, session, request);
    return { revision, files: files.map(file => ({
      ...file,
      diff: sourceDiff(file.path,
        file.before === null ? undefined : Buffer.from(file.before),
        file.after === null ? undefined : Buffer.from(file.after)),
    })) };
  }

  applyProposal(a: EditorAccess, game: string, revision: string, session: string, request: string) {
    return this.exclusive(a, game, async () => {
      // Another project may hold the owner's build slot. Read the pending
      // approval after that wait so a disconnect or decline always wins.
      const { draft, files } = this.pendingProposal(a, game, revision, session, request);
      const delta = (file: ProposedFile) => Buffer.byteLength(file.after ?? '') - Buffer.byteLength(file.before ?? '');
      const edits = [...files].sort((a, b) => delta(a) - delta(b)).map<Edit>(({ path, after }) =>
        after === null ? { op: 'delete', path } : { op: 'write', path, content: after });
      const result = await this.changeLocked(a, draft, edits, true);
      this.chats.cancel(a.account, draft.preview, session, request);
      return result;
    });
  }

  change(a: EditorAccess, game: string, revision: string, edits: Edit[], preview: boolean) {
    return this.exclusive(a, game, () => this.changeLocked(a, this.require(a, game, revision), edits, preview));
  }

  private async changeLocked(a: EditorAccess, d: Draft, edits: Edit[], preview: boolean) {
    const old = this.tree(d);
    const tree = editedTree(old, edits);
    const same =
      old.size === tree.size &&
      [...old].every(([path, bytes]) => {
        const next = tree.get(path);
        return next === bytes || (!!next && Buffer.compare(bytes, next) === 0);
      });
    if (same && (!preview || this.status(a, d).ready)) return { ...this.status(a, d), files: stamp(tree), summary: 'No changes.' };
    if (!same) this.commit(d, old, tree, 'edit', a);
    return this.finish(a, d, tree, preview);
  }

  remove(a: EditorAccess, game: string, revision: string) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      if (d.account !== a.account) throw new DraftError('Only the owner can delete the draft.', 403);
      this.sessions.close(d.preview);
      this.chats.close(d.preview);
      if (this.latest?.preview === d.preview) this.latest = undefined;
      this.lib.remove(d.preview);
      this.db.prepare('DELETE FROM drafts WHERE preview = ?').run(d.preview);
      return { removed: game };
    });
  }

  forget(account: string) {
    this.sessions.close(undefined, account);
    this.chats.close(undefined, account);
    this.db.prepare('DELETE FROM asset_packs WHERE account=?').run(account);
    this.db.prepare('DELETE FROM collaborators WHERE editor=?').run(account);
    for (const row of this.db.prepare('SELECT preview FROM drafts WHERE account = ?').all(account)) {
      this.sessions.close(String(row.preview));
      this.chats.close(String(row.preview));
      if (this.latest?.preview === row.preview) this.latest = undefined;
      this.lib.remove(String(row.preview));
      this.notify?.(String(row.preview), null);
    }
    this.db.prepare('DELETE FROM drafts WHERE account = ?').run(account);
  }

  async cover(a: EditorAccess, game: string, revision: string, how: 'preview' | 'jpeg' | 'remove', preview: boolean, jpeg?: string) {
    const draft = this.require(a,game,revision);
    if (how === 'remove') {
      if (!this.tree(draft).has(coverFile)) throw new DraftError('This draft has no custom Studio cover.',404);
      return this.change(a,game,revision,[{op:'delete',path:coverFile}],preview);
    }
    if (how === 'preview') jpeg = (await this.capture(a,game,revision,true)).image?.data;
    if (!jpeg || !/^[a-zA-Z0-9+/]+={0,2}$/.test(jpeg)) throw new DraftError('Supply a base64 JPEG.');
    const bytes = Buffer.from(jpeg,'base64');
    if (bytes.toString('base64') !== jpeg) throw new DraftError('Supply padded base64.');
    try { checkCover(bytes); }
    catch (err) { throw new DraftError((err as Error).message); }
    return this.change(a,game,revision,[{op:'write',path:coverFile,content:jpeg,encoding:'base64'}],preview);
  }

  async capture(a: EditorAccess, game: string, revision: string, image: boolean) {
    const d = this.require(a, game, revision);
    const { ready, version, studio } = this.status(a, d);
    if (!ready || !version) throw new DraftError('Build this revision successfully before capture.', 409, { studio });
    const result = await this.sessions.request(a.account, d.preview, revision, version, image);
    if (!a.allowed()) throw new DraftError('Access expired.', 403);
    const now = this.status(a, this.require(a, game, revision));
    if (now.version !== version || !now.ready) throw new DraftError('The preview changed. Capture the current revision.', 409);
    if ('error' in result) throw new DraftError(result.error, 409, { studio });
    const { metrics, jpeg } = result.sample;
    return {
      game, revision, version, metrics, source: 'Studio game canvas',
      ...(jpeg && { image: { type: 'image' as const, data: jpeg, mimeType: 'image/jpeg' } }),
    };
  }

  listTests(a:EditorAccess,game:string,revision:string,id?:string) {
    if (!a.allowed()) throw new DraftError('Access expired.', 403);
    return this.plans.list(this.require(a,game,revision).preview,revision,id);
  }

  saveTest(a:EditorAccess,game:string,revision:string,title:string,plan:TestPlan,ref?:TestRef) {
    return this.exclusive(a,game,async()=>this.plans.save(this.require(a,game,revision).preview,title,plan,ref));
  }

  deleteTest(a:EditorAccess,game:string,revision:string,ref:TestRef) {
    return this.exclusive(a,game,async()=>this.plans.delete(this.require(a,game,revision).preview,ref));
  }

  playtest(a: EditorAccess, game: string, revision: string, test: TestPlan|TestRef, timeline=false) {
    return this.exclusive(a, game, async (): Promise<TestResponse> => {
      const d = this.require(a, game, revision);
      const saved='steps' in test?undefined:this.plans.read(d.preview,test);
      const plan='steps' in test?test:saved!.plan;
      const { ready, version } = this.status(a, d);
      if (!ready || !version) throw new DraftError('Build this revision successfully with preview_game before testing it.', 409);
      checkPlan(plan);
      const allowed = () => a.allowed() && this.lookup(a.account, game)?.revision === revision;
      a.reserve(true);
      const start = performance.now();
      const result = await this.lib.playtest(d.preview, version, plan, allowed);
      if (!result || !allowed()) throw new DraftError('Access or preview changed during the test.', 409);
      const { summary, errors, report } = result;
      if (!report && !errors.length) throw new DraftError('This sandbox needs the current playtest runner.', 503);
      const image = report && playtestMap(report,!timeline);
      if(report && !timeline) delete report.trail;
      return {
        revision, version, summary, errors, report, elapsedMs: Math.round(performance.now() - start),
        ...(!('steps' in test) && {savedTest:test}),
        ...(image && { image, mapKey }),
      };
    });
  }

  build(a: EditorAccess, game: string, revision: string, publish: boolean) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      if (publish) {
        if (d.account !== a.account) throw new DraftError('Only the owner can publish.', 403);
        if (!a.publish) throw new DraftError('This token only edits and previews games.', 403);
        if (!this.status(a, d).ready) throw new DraftError('Preview this revision successfully before publishing.', 409);
      }
      return this.finish(a, d, this.tree(d), true, publish);
    });
  }

  private conflict(d: Draft) {
    const current = this.lib.record(d.game);
    if (!current && d.base === null) return null;
    if (d.base && current?.current) {
      const source = this.lib.source(d.game, current.current, d.account);
      if (source && sha(source) === d.base) return null;
    }
    return 'The hosted source or ownership changed. Save your edits separately and reopen the hosted game before publishing.';
  }

  private async finish(a: EditorAccess, d: Draft, tree: Tree, build: boolean, publish = false) {
    const snapshot = () => ({ ...this.status(a, d), files: stamp(tree) });
    if (!build) return snapshot();
    const conflict = () => {
      if (!a.allowed() || this.lookup(a.account, d.game)?.revision !== d.revision)
        return 'Editing access or revision changed during the build.';
      return publish ? this.conflict(d) : null;
    };
    try {
      const why = conflict();
      if (why) throw new DraftError(why, 409);
      const admit = a.reserve(!publish);
      const started = performance.now();
      const zip = publish ? zipSync(Object.fromEntries(tree), { level: 1 }) : null;
      const result = zip
        ? await this.lib.upload(zip, d.account, d.game, admit, { conflict, origin: this.origin(d.preview) })
        : await this.lib.preview(tree, d.account, d.preview, admit, conflict);
      const buildMs = Math.round(performance.now() - started);
      if (!result.ok) {
        const problems = result.problems.slice(0, 20).map((p) => p.slice(0, 2000));
        if (!publish) {
          d.problems = JSON.stringify(problems);
          d.tested = null;
          this.db.prepare('UPDATE drafts SET problems = ?, tested = NULL WHERE preview = ?').run(d.problems, d.preview);
        }
        throw new DraftError(publish ? 'Publication failed.' : 'Draft saved. Preview build failed.', result.status, { problems });
      }
      if (zip) {
        this.db.prepare('UPDATE drafts SET base = ? WHERE preview = ?').run(sha(zip), d.preview);
        return { ...snapshot(), url: this.link(a.site, d.game), summary: result.summary, buildMs };
      }
      d.tested = d.revision;
      d.problems = null;
      this.db.prepare('UPDATE drafts SET tested = revision, problems = NULL WHERE preview = ?').run(d.preview);
      return { ...snapshot(), summary: result.summary, buildMs };
    } catch (err) {
      if (err instanceof DraftError) throw new DraftError(err.message, err.status, { ...snapshot(), ...err.data });
      throw err;
    }
  }
}
