// The remote editor uses a virtual tree per (account, game). Paths are never paths on the server.
// Only the packager writes files, in its normal disposable build directory.
import { randomBytes, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { zipSync } from 'fflate';
import { GAME_ID, PREVIEW_ID } from '../package/link';
import { readGameZip, skipped } from '../package/zip';
import { components, cuts, families, finishes, readScene } from '../api/scene';
import { projectFiles, generate, sceneServer, restore, describe, starter, slug, type Template } from '../studio/project';
import type { ErrorLog } from './errors';
import type { GameLibrary, Admit } from './library';

export interface EditorAccess {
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

export class DraftError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly data: object = {},
  ) {
    super(message);
  }
}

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

/** Persistent private sources. A separate, unlisted game holds only the last passing preview build. */
export class Drafts {
  private readonly db: DatabaseSync;
  private busy = new Set<string>();
  /** The most recently edited snapshot only. File contents are immutable between commits. */
  private latest?: { preview: string; revision: string; files: Tree };
  constructor(
    private lib: GameLibrary,
    private errors?: ErrorLog,
    private notify?: (preview: string, state: string | null) => void,
  ) {
    this.db = new DatabaseSync(lib.editorPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS drafts (
        account TEXT NOT NULL, game TEXT NOT NULL, preview TEXT UNIQUE NOT NULL, revision TEXT NOT NULL,
        base TEXT, tested TEXT, problems TEXT, PRIMARY KEY (account, game)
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
  }

  close() {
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
    return d && { preview: d.preview, state: this.state(d) };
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
      revision: d.revision,
      previewId: d.preview,
      state: this.state(d),
      version,
      play: playable ? this.link(a.site, d.preview) : null,
      studio: this.link(a.site, d.preview, 'studio'),
      hosting: playable ? (ready ? 'live' : 'last_good_build') : 'offline',
      ready,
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
      templates: ['hunt', 'jumps', 'sprint', 'rover'],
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

  read(a: EditorAccess, game: string, path: string, encoding: 'utf8' | 'base64', offset: number, limit: number) {
    const d = this.require(a, game);
    const row = this.db.prepare('SELECT content FROM files WHERE preview = ? AND path = ?').get(d.preview, checked(path));
    if (!row) throw new DraftError('File not found: ' + path, 404);
    const bytes = row.content as Uint8Array;
    const value = encoding === 'base64' ? Buffer.from(bytes).toString('base64') : decode(bytes);
    const content = value.slice(offset, offset + limit);
    return {
      game,
      path,
      revision: d.revision,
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

  private commit(d: Draft, old: Tree, tree: Tree, fresh: boolean) {
    validate(tree);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (fresh)
        this.db
          .prepare('INSERT INTO drafts(account,game,preview,revision,base) VALUES (?,?,?,?,?)')
          .run(d.account, d.game, d.preview, d.revision, d.base);
      else {
        const revision = nonce();
        const result = this.db
          .prepare('UPDATE drafts SET revision = ?, problems = NULL WHERE preview = ? AND revision = ?')
          .run(revision, d.preview, d.revision);
        if (!result.changes) throw new DraftError('The project changed. Read it again.', 409);
        d.revision = revision;
        d.problems = null;
      }
      const drop = this.db.prepare('DELETE FROM files WHERE preview = ? AND path = ?');
      const put = this.db.prepare('INSERT OR REPLACE INTO files VALUES (?, ?, ?)');
      for (const name of old.keys()) if (!tree.has(name)) drop.run(d.preview, name);
      for (const [name, value] of tree) if (old.get(name) !== value) put.run(d.preview, name, value);
      this.db.exec('COMMIT');
      this.latest = { preview: d.preview, revision: d.revision, files: tree };
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private async exclusive<T>(a: EditorAccess, game: string, run: () => Promise<T>) {
    const owner = this.lookup(a.account, game)?.account ?? a.account;
    if (this.busy.has(owner)) throw new DraftError('Another edit or build is in progress. Retry when it finishes.', 409);
    const before = this.channel(a.account, game);
    this.busy.add(owner);
    try {
      return await run();
    } finally {
      this.busy.delete(owner);
      const after = this.channel(a.account, game);
      if (before && before.state !== after?.state) this.notify?.(before.preview, after?.state ?? null);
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
    options?: { template?: Template; title?: string; idea?: string; files?: Record<string, string> },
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
      if (options) {
        if (this.lib.unavailable(game))
          throw new DraftError('ID unavailable. Choose another or use open_game to edit your own hosted game.', 409);
        const p = starter(options.template);
        const project = options.idea ? (describe(p, options.idea) ?? p) : p;
        const files = options.files ?? projectFiles({ ...project, id: game, title: options.title ?? project.title });
        tree = new Map(Object.entries(files).map(([key, value]) => [checked(key), Buffer.from(value)]));
      } else {
        const current = this.lib.record(game)?.current;
        const source = current && this.lib.source(game, current, a.account);
        if (!source) throw new DraftError('No hosted game with this ID owned by your account.', 404);
        d.base = sha(source);
        const { files, root } = readGameZip(source);
        const prefix = root ? root + '/' : '';
        tree = new Map([...files].filter(([name]) => name.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value]));
      }
      if (!a.allowed()) throw new DraftError('Editing access expired.', 403);
      this.commit(d, new Map(), tree, true);
      return this.finish(a, d, tree, preview);
    });
  }

  invite(a: EditorAccess, game: string, revision: string, revoke: boolean) {
    const d = this.require(a, game, revision);
    if (d.account !== a.account) throw new DraftError('Only the owner can manage editors.', 403);
    if (this.busy.has(a.account)) throw new DraftError('Wait for the build to finish.', 409);
    if (revoke) {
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

  scene(a: EditorAccess, game: string) {
    const d = this.require(a, game);
    const files = this.tree(d);
    const raw = files.get('blockyard.studio.json');
    let p;
    try {
      const data = raw && JSON.parse(decode(raw));
      if (data?.version === 1) p = restore(data.project);
    } catch {
      /* handled below */
    }
    if (!p) throw new DraftError('This draft has no valid Studio project.');
    const server = files.get('server.ts');
    const original = generate(p)['server.ts'];
    const editable = !!server && sceneServer(original, decode(server), original) !== undefined;
    return {
      revision: d.revision,
      editable,
      settings: { template: p.template, theme: p.theme, count: p.count },
      objects: p.scene,
      families,
      cuts,
      finishes: Object.keys(finishes),
      components,
    };
  }

  setScene(a: EditorAccess, game: string, revision: string, objects: unknown, preview: boolean) {
    const d = this.require(a, game, revision);
    const tree = this.tree(d),
      server = tree.get('server.ts'),
      settings = tree.get('blockyard.studio.json');
    let p;
    try {
      const data = settings && JSON.parse(decode(settings));
      if (data?.version === 1) p = restore(data.project);
    } catch {
      /* invalid settings are handled below */
    }
    if (!p || !server) throw new DraftError('This draft has no valid Studio project.');
    const baseline = generate(p);
    const original = baseline['server.ts'];
    try {
      p.scene = readScene(objects);
    } catch (e) {
      throw new DraftError((e as Error).message);
    }
    const files = projectFiles({ ...p, edits: {} });
    const meta = tree.get('meta.ts');
    const refreshControls = meta && decode(meta) === baseline['meta.ts'] && files['meta.ts'] !== baseline['meta.ts'];
    const merged = sceneServer(original, decode(server), files['server.ts']);
    if (merged === undefined) throw new DraftError('Manual edits outside the live rule block. Edit the source directly.', 409);
    return this.change(
      a,
      game,
      revision,
      [
        { op: 'write', path: 'blockyard.studio.json', content: files['blockyard.studio.json'] },
        { op: 'write', path: 'server.ts', content: merged },
        ...(refreshControls ? [{ op: 'write' as const, path: 'meta.ts', content: files['meta.ts'] }] : []),
      ],
      preview,
    );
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
      this.commit(d, this.tree(d), next, false);
      return this.finish(a, d, next, true);
    });
  }

  change(a: EditorAccess, game: string, revision: string, edits: Edit[], preview: boolean) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      const old = this.tree(d);
      const tree = new Map(old);
      // Bound intermediate memory, then validate the final directory layout once at commit.
      let size = 0;
      for (const bytes of old.values()) size += bytes.length;
      for (const edit of edits) {
        size += apply(tree, edit);
        if (size > 16 * mb) throw new DraftError('Remote projects can contain up to 16 MB of files.');
      }
      const same =
        old.size === tree.size &&
        [...old].every(([path, bytes]) => {
          const next = tree.get(path);
          return next === bytes || (!!next && Buffer.compare(bytes, next) === 0);
        });
      if (same && (!preview || this.status(a, d).ready)) return { ...this.status(a, d), files: stamp(tree), summary: 'No changes.' };
      if (!same) this.commit(d, old, tree, false);
      return this.finish(a, d, tree, preview);
    });
  }

  remove(a: EditorAccess, game: string, revision: string) {
    return this.exclusive(a, game, async () => {
      const d = this.require(a, game, revision);
      if (d.account !== a.account) throw new DraftError('Only the owner can delete the draft.', 403);
      if (this.latest?.preview === d.preview) this.latest = undefined;
      this.lib.remove(d.preview);
      this.db.prepare('DELETE FROM drafts WHERE preview = ?').run(d.preview);
      return { removed: game };
    });
  }

  forget(account: string) {
    this.db.prepare('DELETE FROM collaborators WHERE editor=?').run(account);
    for (const row of this.db.prepare('SELECT preview FROM drafts WHERE account = ?').all(account)) {
      if (this.latest?.preview === row.preview) this.latest = undefined;
      this.lib.remove(String(row.preview));
      this.notify?.(String(row.preview), null);
    }
    this.db.prepare('DELETE FROM drafts WHERE account = ?').run(account);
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
        ? await this.lib.upload(zip, d.account, d.game, admit, { conflict })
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
