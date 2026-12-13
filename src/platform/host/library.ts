import type { TestPlan } from '../studio/playtest-model';
// The games a server hosts that aren't compiled into it (docs/PROPOSAL-UPLOADS.md): uploaded, or
// built from a folder (`--package`). Kept on disk, so they outlast a restart or a deploy:
//
//   <root>/<id>/library.json               who owns it, its versions, the current one, listed or not
//   <root>/<id>/<version>/…                a built version (see package/build.ts)
//   <root>/<id>/assets/…                   its files, shared by its versions
//   <root>/<id>/source/<version>.zip       what each version was built from
//
// A new version is built in a folder of its own (<root>/.incoming/), smoke-tested in a thread of
// its own (the server's main thread never runs a built game's code), and only then moved in and
// made current. Rooms already running keep the version they started with.
import { randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GameDefinition, GameMeta } from '../api/types';
import type { RemixCredit, RemixKey } from '../remix';
import { templateCover } from '../cover';
import type { BuiltGame } from '../package/build';
import { BuildError, GAME_ID, PREVIEW_ID, packagePath, type PackageManifest } from '../package/link';
import { unzipGame, writeTree, zipFolder } from '../package/zip';
import type { Worker } from 'node:worker_threads';
import type { SmokeResult } from './packaged';
import type { SmokeWorkerData, SmokeWorkerResult } from './room-worker';

/** Only swap a marked update function if the rest of the compiled module is unchanged. */
function unchangedOutsideUpdate(old:string,next:string) {
  const cut = (code:string) => {
    const a=code.split('/*! @live-begin */'),b=code.split('/*! @live-end */');
    if(a.length!==2||b.length!==2||!a[1].includes('/*! @live-end */')||!b[1].trimStart().startsWith('live('))return null;
    return [a[0],b[1]];
  };
  const before=cut(old), after=cut(next);
  return !!before&&!!after&&before[0]===after[0]&&before[1]===after[1];
}

/** One built version, as the library keeps it. */
export interface VersionRecord {
  version: string;
  /** When it was built (ISO time). */
  built: string;
  /** Who uploaded it: an account's id, or `local` (`--package`), or `dev` (a development server's guest). */
  by: string;
  /** Its meta, as its server code defines it (from the smoke test). */
  meta: GameMeta;
  /** Its last smoke test: on which platform build (`LibraryOptions.platform`), and how it went. */
  check?: VersionCheck;
}

/** A version's smoke test against one build of the platform. */
export interface VersionCheck {
  platform: string;
  ok: boolean;
  /** When (ISO time). */
  at: string;
  /** What went wrong. */
  errors?: string[];
}

export interface BuildGuard {
  preview?: boolean;
  origin?: RemixCredit;
  /** Check again after waiting for the build and smoke test, right before switching versions. */
  conflict(): string | null;
}

/** A game in the library (`library.json`). */
export interface GameRecord {
  id: string;
  /** Who may upload versions of it and manage it (accounts' ids, or `local`). */
  owners: string[];
  /** The version new rooms run (null: not hosted). */
  current: string | null;
  /** In the community directory (else found by its link only). */
  listed: boolean;
  /** Explicit consent for one current ZIP only. */
  remix?: RemixKey & { by: string; at: string; files: number; bytes: number; template?: string };
  /** Retain credit independently of any editable files. */
  origin?: RemixCredit;
  /**
   * The home page: its owners asked for it, an admin approved (it's on the shelf) or declined it
   * (absent: nobody asked). Approval is for the game, its new versions too, until taken back.
   */
  home?: 'asked' | 'approved' | 'declined';
  /** Its versions, oldest first (the last `KEEP_VERSIONS`). */
  versions: VersionRecord[];
  created: string;
}

/** A version the server can run: where it is, and its manifest and meta. */
export interface HostedVersion {
  id: string;
  version: string;
  dir: string;
  manifest: PackageManifest;
  meta: GameMeta;
}

/** An uploader's limits, asked once a game's id is known: why it may not go up (or null). */
export type Admit = (id: string, isNew: boolean, bytes: number) => string | null;

export type UploadResult = { ok: true; id: string; version: string; record: GameRecord; summary: string } | { ok: false; status: number; problems: string[] };

export interface LibraryOptions {
  /** Where it's kept (`<data>/games`). */
  root: string;
  /** The server's address as players reach it: where a game's files are named. */
  publicUrl: string;
  /** Ids no upload may take (the games compiled into the server). */
  taken(id: string): boolean;
  /** Build a game's folder into `out` (package/build.ts's `buildGame`, which loads esbuild: only when building). */
  build(folder: string, out: string, id: string | undefined, staged?: boolean): Promise<BuiltGame>;
  /** Smoke-test a built version (its folder), in a thread of its own. */
  smoke(dir: string, plan?: TestPlan): Promise<SmokeResult>;
  /**
   * Which build of the platform this is (a hash of the server's code and the engine): a game's
   * current version is smoke-tested again (`recheck`) when the platform it last passed on differs.
   */
  platform: string;
  log?(line: string): void;
}

/** Ids no game may have: the server's own routes (`/g/mine`, `/g/directory`). */
const RESERVED = new Set(['mine', 'directory', 'admin']);
/** How long the library's activity log keeps what happened (days). */
const ACTIVITY_DAYS = 90;

/** Something that happened in the library (the admin's recent activity). */
export interface Activity {
  at: string;
  /** Who did it (an account's id, `local`, `dev`, `server`). */
  by: string;
  game?: string;
  text: string;
}

/** Versions kept of each game (with their files): older ones go. */
export const KEEP_VERSIONS = 10;

export class GameLibrary {
  private games = new Map<string, GameRecord>();
  /** Builds one at a time (each takes a core and some memory for a few seconds). */
  private queue: Promise<unknown> = Promise.resolve();
  /** Told when a game's hosting changes (a new current version, listed, gone): its id. */
  onChange: ((id: string, sameServerAs?: string, hotCode?: string) => void) | null = null;

  private constructor(private o: LibraryOptions) {}

  /** The library at `o.root`, as it was left. */
  static open(o: LibraryOptions): GameLibrary {
    const lib = new GameLibrary(o);
    mkdirSync(o.root, { recursive: true });
    rmSync(join(o.root, '.incoming'), { recursive: true, force: true });
    for (const id of readdirSync(o.root)) {
      const file = join(o.root, id, 'library.json');
      if (!GAME_ID.test(id) || !existsSync(file)) continue;
      try {
        const record = JSON.parse(readFileSync(file, 'utf8')) as GameRecord;
        if (record.id === id) lib.games.set(id, record);
      } catch (err) {
        o.log?.(`[library] ${id}: library.json unreadable (${err instanceof Error ? err.message : String(err)}); not hosted`);
      }
    }
    return lib;
  }

  /** Every game in it. */
  records(): GameRecord[] {
    return [...this.games.values()];
  }

  record(id: string): GameRecord | undefined {
    return this.games.get(id);
  }

  /** A version of a game, if it's kept. */
  version(id: string, version: string): HostedVersion | undefined {
    const v = this.games.get(id)?.versions.find((r) => r.version === version);
    if (!v) return undefined;
    const dir = join(this.o.root, id, version);
    try {
      const r = this.games.get(id);
      const fallback = r?.remix?.version === version && templateCover(r.remix.template);
      const meta = !v.meta.cover && fallback ? { ...v.meta,cover:fallback } : v.meta;
      return { id, version, dir, manifest: JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')) as PackageManifest, meta };
    } catch {
      return undefined;
    }
  }

  /** The version new rooms of a game run (none: not hosted). */
  current(id: string): HostedVersion | undefined {
    const r = this.games.get(id);
    return r?.current ? this.version(id, r.current) : undefined;
  }

  /** The server's address as players reach it. */
  get publicUrl(): string {
    return this.o.publicUrl;
  }

  /** Where a game's files are kept (`<root>/<id>`). */
  folder(id: string): string {
    return join(this.o.root, id);
  }

  /** Owner-only access to the exact ZIP someone uploaded. Never exposed by the public file routes. */
  source(id: string, version: string, account: string): Uint8Array | undefined {
    const game = this.record(id);
    if (PREVIEW_ID.test(id) || !game?.owners.includes(account) || !game.versions.some((v) => v.version === version)) return;
    return readFileSync(join(this.folder(game.id), 'source', version + '.zip'));
  }

  get editorPath() {
    return join(this.o.root, '.drafts.sqlite');
  }

  /** What a room of a game's version needs to run it (`RoomSpec.package`). */
  spec(v: HostedVersion) {
    return { dir: v.dir, publicUrl: this.o.publicUrl, version: v.version, client: this.o.publicUrl + packagePath.version(v.id, v.version, 'client.js'), modules: v.manifest.modules.client };
  }

  /**
   * A game's current version as the server's main thread knows it: its meta only (its code runs
   * only in its rooms' threads), as a definition.
   */
  definition(id: string): GameDefinition | undefined {
    const v = this.current(id);
    return v ? ({ ...v.meta, id } as GameDefinition) : undefined;
  }

  /**
   * Why a game can't be played (its current version failed its smoke test on this platform: a
   * platform update broke it), or null.
   */
  broken(id: string): VersionCheck | null {
    const r = this.games.get(id);
    const check = r?.versions.find((v) => v.version === r.current)?.check;
    return check && !check.ok ? check : null;
  }

  /**
   * Smoke-test hosted games' current versions again on this build of the platform: those last
   * checked on another (`force`: all, or just `only`). A failing one is broken (not listed, not
   * played, its owners told) until it passes again or a new version is uploaded. One at a time,
   * like builds. What it found: each game checked, and whether it passed.
   */
  recheck({ force = false, only }: { force?: boolean; only?: string } = {}): Promise<{ id: string; ok: boolean }[]> {
    const due = [...this.games.values()].filter((r) => r.current && (!only || r.id === only) && (force || r.versions.find((v) => v.version === r.current)?.check?.platform !== this.o.platform));
    const run = this.queue.then(async () => {
      const found: { id: string; ok: boolean }[] = [];
      for (const r of due) {
        const v = r.current ? this.version(r.id, r.current) : undefined;
        const kept = r.versions.find((x) => x.version === r.current);
        if (!v || !kept) continue;
        const smoke = await this.o.smoke(v.dir).catch((err: unknown) => ({ ok: false, errors: [err instanceof Error ? err.message : String(err)], summary: 'the smoke test failed' }) as SmokeResult);
        const ok = smoke.ok;
        kept.check = { platform: this.o.platform, ok, at: new Date().toISOString(), ...(ok ? {} : { errors: smoke.errors.slice(0, 10) }) };
        this.save(r);
        found.push({ id: r.id, ok });
        if (!ok) this.note('server', `broken by a platform update (${this.o.platform}): ${smoke.errors[0]?.split('\n')[0]}`, r.id);
        this.o.log?.(`[library] ${r.id}: version ${v.version} ${ok ? 'passes' : 'FAILS'} its smoke test on platform ${this.o.platform}${ok ? '' : `: ${smoke.errors[0]?.split('\n')[0]}`}`);
      }
      return found;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  unavailable(id: string) {
    return this.games.has(id) || this.o.taken(id) || RESERVED.has(id) || PREVIEW_ID.test(id);
  }

  /** Who may manage a game: its owners (anyone, for a game nobody has yet). */
  mayManage(id: string, who: string): boolean {
    const r = this.games.get(id);
    return !r || r.owners.includes(who);
  }

  /**
   * Build and host an uploaded zip of a game's folder, by `by`. `id`: under another id than its
   * meta's. `admit`: the uploader's limits, asked once the game's id is known (whether it's a new
   * game of theirs): why not, or null.
   */
  upload(zip: Uint8Array, by: string, id?: string, admit?: Admit, guard?: BuildGuard): Promise<UploadResult> {
    return this.serially<UploadResult>(async (work) => {
      let folder: string;
      try {
        folder = unzipGame(zip, join(work, 'src'));
      } catch (err) {
        return { ok: false, status: 400, problems: [err instanceof Error ? err.message : String(err)] };
      }
      return this.add(folder, zip, by, id, work, admit, guard);
    });
  }

  // Keep at most one isolated source folder warm. The build queue serializes access, and
  // Drafts shares immutable byte arrays across revisions for files the editor didn't touch.
  private staged?: { id: string; files: ReadonlyMap<string, Uint8Array> };

  private get stage() {
    return join(this.o.root, '.incoming', 'preview');
  }

  clearPreviewSource() {
    this.staged = undefined;
    rmSync(this.stage, { recursive: true, force: true });
  }

  private preparePreview(id: string, files: ReadonlyMap<string, Uint8Array>) {
    const folder = join(this.stage, 'game');
    const prior = this.staged;
    // Start clean on project swaps and removals, including case-only renames and file/directory swaps.
    // Forget the cache before writing so a failed disk operation can't leave a partially valid cache.
    this.staged = undefined;
    if (prior?.id === id && existsSync(folder) && [...prior.files.keys()].every((p) => files.has(p))) {
      writeTree(new Map([...files].filter(([path, bytes]) => prior.files.get(path) !== bytes)), folder);
    } else {
      this.clearPreviewSource();
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      writeFileSync(join(this.stage, 'package.json'), '{ "type": "module" }\n');
      writeTree(files, folder);
    }
    this.staged = { id, files };
    return folder;
  }

  /** Run the built package through the same host isolation and queue used for uploads. */
  playtest(id: string, version: string, plan: TestPlan, allowed: () => boolean) {
    return this.serially<SmokeResult | null>(async () => {
      const current = this.current(id);
      if (!current || current.version !== version || !PREVIEW_ID.test(id) || !allowed()) return null;
      return this.o.smoke(current.dir, plan);
    });
  }

  /** Preflight an unaccepted change in a disposable directory. The preview
   * cache, hosted assets, running rooms and release history stay untouched. */
  testProposal(files: ReadonlyMap<string, Uint8Array>, id: string, plan: TestPlan, allowed: () => boolean) {
    return this.serially<SmokeResult | null>(async work => {
      if (!PREVIEW_ID.test(id) || !allowed()) return null;
      const folder = join(work, 'game');
      mkdirSync(folder, { mode: 0o700 });
      writeFileSync(join(work, 'package.json'), '{ "type": "module" }\n');
      writeTree(files, folder);
      let built: BuiltGame;
      try {
        built = await this.o.build(folder, join(work, 'out'), id, true);
      } catch (err) {
        if (err instanceof BuildError) return { ok: false, errors: err.problems, summary: 'Proposal build failed.' };
        throw err;
      }
      if (!allowed() || built.id !== id) return null;
      return this.o.smoke(built.dir, plan);
    });
  }

  preview(files: ReadonlyMap<string, Uint8Array>, by: string, id: string, admit: Admit, conflict: BuildGuard['conflict']) {
    return this.serially<UploadResult>(async (work) => {
      const why = conflict();
      if (why) return { ok: false, status: 409, problems: [why] };
      const folder = this.preparePreview(id, files);
      return this.add(folder, null, by, id, work, admit, { preview: true, conflict });
    });
  }

  /** Build and host the game in a folder on this machine (`--package`), by `by`. */
  install(folder: string, by: string, id?: string): Promise<UploadResult> {
    return this.serially<UploadResult>(async (work) => {
      let zip: Uint8Array;
      try {
        zip = zipFolder(folder);
      } catch (err) {
        return { ok: false, status: 400, problems: [err instanceof Error ? err.message : String(err)] };
      }
      return this.add(folder, zip, by, id, work);
    });
  }

  /** Make a kept version the current one (back to an older one, say). */
  setCurrent(id: string, version: string | null): boolean {
    const r = this.games.get(id);
    if (!r || (version !== null && !r.versions.some((v) => v.version === version))) return false;
    if (r.current !== version) delete r.remix;
    r.current = version;
    this.save(r);
    return true;
  }

  /** A game's home page state (see `GameRecord.home`; null: none). */
  setHome(id: string, home: GameRecord['home'] | null): boolean {
    const r = this.games.get(id);
    if (!r) return false;
    if (home) r.home = home;
    else delete r.home;
    if (!r.listed && home !== 'approved') delete r.remix;
    this.save(r);
    return true;
  }

  /** Note something that happened (kept in `<root>/activity.jsonl` for 90 days). */
  note(by: string, text: string, game?: string) {
    const entry: Activity = { at: new Date().toISOString(), by, ...(game ? { game } : {}), text };
    const file = join(this.o.root, 'activity.jsonl');
    try {
      appendFileSync(file, `${JSON.stringify(entry)}\n`);
      // Once a day, what's older than 90 days goes.
      if (Date.now() - this.trimmed < 24 * 3600_000) return;
      this.trimmed = Date.now();
      const since = new Date(Date.now() - ACTIVITY_DAYS * 24 * 3600_000).toISOString();
      const lines = readFileSync(file, 'utf8').trim().split('\n');
      const kept = lines.filter((l) => (/"at":"([^"]+)"/.exec(l)?.[1] ?? '') >= since);
      if (kept.length < lines.length) writeFileSync(file, kept.length ? `${kept.join('\n')}\n` : '');
    } catch {
      // (the activity log is a convenience)
    }
  }
  private trimmed = 0;

  /** What happened lately, newest first. */
  activity(limit = 200): Activity[] {
    try {
      const lines = readFileSync(join(this.o.root, 'activity.jsonl'), 'utf8').trim().split('\n').slice(-limit).reverse();
      return lines.flatMap((l) => {
        try {
          return [JSON.parse(l) as Activity];
        } catch {
          return [];
        }
      });
    } catch {
      return [];
    }
  }

  setListed(id: string, listed: boolean): boolean {
    const r = this.games.get(id);
    if (!r) return false;
    r.listed = listed;
    if (!listed) delete r.remix;
    this.save(r);
    return true;
  }

  setRemix(id: string, release: GameRecord['remix'], list = false) {
    const r = this.games.get(id);
    if (!r || PREVIEW_ID.test(id)) return false;
    if (release) {
      if (release.game !== id || release.version !== r.current || !r.owners.includes(release.by)) return false;
      if (!r.listed && r.home !== 'approved') {
        if (!list) return false;
        r.listed = true;
      }
      r.remix = release;
    } else delete r.remix;
    this.save(r);
    return true;
  }

  /** Delete a game for good: its versions, files, source and record (its data in its own database stays). */
  remove(id: string): boolean {
    if (this.staged?.id === id) this.clearPreviewSource();
    if (!this.games.has(id)) return false;
    this.games.delete(id);
    this.sizes.delete(id);
    rmSync(this.folder(id), { recursive: true, force: true });
    this.onChange?.(id);
    return true;
  }

  /** Add or remove an owner (a game keeps at least one). */
  setOwner(id: string, account: string, owner: boolean): boolean {
    const r = this.games.get(id);
    if (!r || (!owner && r.owners.length === 1 && r.owners[0] === account)) return false;
    r.owners = owner ? [...new Set([...r.owners, account])] : r.owners.filter((o) => o !== account);
    if (r.remix && !r.owners.includes(r.remix.by)) delete r.remix;
    this.save(r);
    return true;
  }

  /** Builds waiting or under way. */
  get waiting(): number {
    return this.queued;
  }
  private queued = 0;

  /**
   * What the games `by` created (whose first owner they are) take: how many, and their bytes on disk
   * (their versions, sources and files).
   */
  usage(by: string): { games: number; bytes: number } {
    const mine = [...this.games.values()].filter((r) => r.owners[0] === by);
    return { games: mine.filter(r => !PREVIEW_ID.test(r.id)).length, bytes: mine.reduce((n, r) => n + this.size(r.id), 0) };
  }

  /** A game's bytes on disk (counted once, again after it changes). */
  private size(id: string): number {
    const known = this.sizes.get(id);
    if (known !== undefined) return known;
    const bytes = existsSync(this.folder(id)) ? dirBytes(this.folder(id)) : 0;
    this.sizes.set(id, bytes);
    return bytes;
  }
  private sizes = new Map<string, number>();

  private serially<T = UploadResult>(run: (work: string) => Promise<T>): Promise<T> {
    this.queued++;
    const next = this.queue.then(async () => {
      const work = join(this.o.root, '.incoming', randomBytes(6).toString('hex'));
      mkdirSync(work, { recursive: true });
      try {
        return await run(work);
      } finally {
        this.queued--;
        rmSync(work, { recursive: true, force: true });
      }
    });
    this.queue = next.catch(() => {});
    return next;
  }

  /** Build `folder` in `work`, check it may be hosted, smoke-test it, move it in and make it current. */
  private async add(folder: string, zip: Uint8Array | null, by: string, asId: string | undefined, work: string, admit?: Admit, guard?: BuildGuard): Promise<UploadResult> {
    let built: BuiltGame;
    try {
      built = await this.o.build(folder, join(work, 'out'), asId, guard?.preview);
    } catch (err) {
      if (err instanceof BuildError) {
        this.note(by, `upload refused: ${err.problems[0]}`, asId);
        return { ok: false, status: 400, problems: err.problems };
      }
      throw err;
    }
    const { id, version } = built;
    const refuse = (status: number, problems: string[]): UploadResult => {
      this.note(by, `upload refused: ${problems[0]}`, id);
      return { ok: false, status, problems };
    };
    if (PREVIEW_ID.test(id) !== !!guard?.preview) return refuse(409, ['This ID is reserved for live previews']);
    if (RESERVED.has(id)) return refuse(409, [`"${id}" is a word the server keeps for itself: give your game another id`]);
    if (this.o.taken(id)) return refuse(409, [`"${id}" is a game this server has built in: give yours another id`]);
    if (!this.mayManage(id, by)) return refuse(403, [`"${id}" is someone else's game: ask one of its owners to add you, or give yours another id`]);
    // What it would add on disk: its built code, its files not kept yet, its source.
    const home = this.folder(id);
    const previous = guard?.preview ? this.current(id) : undefined;
    const check = previous && this.record(id)?.versions.find(v => v.version === previous.version)?.check;
    const tested = check?.ok && check.platform === this.o.platform ? previous : undefined;
    if (tested?.version === version) {
      const conflict = guard?.conflict();
      if (conflict) return refuse(409, [conflict]);
      return { ok: true, id, version, record: this.record(id)!, summary: 'Compiled output unchanged. Preview kept running.' };
    }
    const adds = (zip?.length ?? 0) + dirBytes(built.dir) + built.manifest.assets.filter((a) => !existsSync(join(home, 'assets', a))).reduce((n, a) => n + statSync(join(work, 'out', id, 'assets', a)).size, 0);
    const over = admit?.(id, !this.games.has(id), adds);
    if (over) return refuse(403, [over]);
    // A client-only preview edit cannot affect a byte-identical simulation with the same assets.
    // Public releases always run a fresh test, even for an unchanged version.
    const sameServer = tested && JSON.stringify(tested.manifest.assets) === JSON.stringify(built.manifest.assets)
      && readFileSync(join(built.dir,'server.js')).equals(readFileSync(join(tested.dir,'server.js')));
    let hotCode:string|undefined;
    if (tested&&!sameServer&&built.manifest.workers.length===0&&tested.manifest.workers.length===0
        &&JSON.stringify(tested.manifest.assets)===JSON.stringify(built.manifest.assets)
        &&readFileSync(join(built.dir,'client.js')).equals(readFileSync(join(tested.dir,'client.js')))) {
      const next=readFileSync(join(built.dir,'server.js'),'utf8');
      if(next.length<256000 && unchangedOutsideUpdate(readFileSync(join(tested.dir,'server.js'),'utf8'),next))hotCode=next;
    }
    const smoke: SmokeResult = tested && sameServer
      ? {ok:true, meta:tested.meta, errors:[], summary:'Client rebuilt. Reused the passing server test.'}
      : await this.o.smoke(built.dir);
    if (!smoke.ok || !smoke.meta) return refuse(400, [`it failed its smoke test (${smoke.summary}):`, ...smoke.errors]);
    const conflict = guard?.conflict();
    if (conflict) return refuse(409, [conflict]);
    if (!this.mayManage(id, by)) return refuse(403, ['You no longer own this game']);
    // Moved in: the version, its new files, its source.
    mkdirSync(join(home, 'assets'), { recursive: true });
    if (zip) mkdirSync(join(home, 'source'), { recursive: true });
    if (!existsSync(join(home, version))) renameSync(built.dir, join(home, version));
    for (const name of built.manifest.assets) if (!existsSync(join(home, 'assets', name))) cpSync(join(work, 'out', id, 'assets', name), join(home, 'assets', name));
    if (zip) writeFileSync(join(home, 'source', `${version}.zip`), zip);
    const now = new Date().toISOString();
    const r: GameRecord = this.games.get(id) ?? { id, owners: [by], current: null, listed: false, versions: [], created: now };
    // Even an identical compiled build can contain different private source.
    delete r.remix;
    if (!r.origin && guard?.origin && !guard.preview) r.origin = guard.origin;
    const cover = built.manifest.cover ?
      this.o.publicUrl + packagePath.asset(id,'assets/' + built.manifest.cover) : smoke.meta.cover || built.manifest.starter;
    const meta = { ...smoke.meta, id, ...(cover && {cover}) };
    r.versions = [...r.versions.filter((v) => v.version !== version), { version, built: now, by, meta, check: { platform: this.o.platform, ok: true, at: now } }];
    r.current = version;
    // Older versions go (their code and source; files still in use stay).
    while (r.versions.length > (guard?.preview ? 2 : KEEP_VERSIONS)) {
      const old = r.versions.shift()!;
      rmSync(join(home, old.version), { recursive: true, force: true });
      rmSync(join(home, 'source', `${old.version}.zip`), { force: true });
    }
    this.games.set(id, r);
    if (guard?.preview) {
      const live = new Set(r.versions.flatMap((v) => this.version(id, v.version)?.manifest.assets ?? []));
      for (const name of readdirSync(join(home, 'assets'))) if (!live.has(name)) rmSync(join(home, 'assets', name), { force: true });
    }
    this.sizes.delete(id);
    this.save(r, sameServer || hotCode ? tested?.version : undefined, hotCode);
    this.o.log?.(`[library] ${id}: version ${version} by ${by} (${smoke.summary})`);
    if (!guard?.preview) this.note(by, `uploaded version ${version} (${smoke.meta.title})`, id);
    return { ok: true, id, version, record: r, summary: smoke.summary };
  }

  private save(r: GameRecord, sameServerAs?: string, hotCode?: string) {
    const file = join(this.folder(r.id), 'library.json');
    mkdirSync(this.folder(r.id), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(r, null, 1));
    renameSync(`${file}.new`, file);
    this.onChange?.(r.id, sameServerAs, hotCode);
  }
}

/**
 * Smoke-test built games each in a thread of its own (a room's worker in smoke mode: the server's
 * main thread never runs a built game's code), given `limit` seconds.
 */
export function smokeInThread(start: (data: SmokeWorkerData) => Worker, wasm: Uint8Array | WebAssembly.Module, publicUrl: string, limit = 120): (dir: string, plan?: TestPlan) => Promise<SmokeResult> {
  return (dir, plan) => {
    const thread = start({ smoke: { dir, publicUrl, plan }, wasm });
    return new Promise<SmokeResult>((done) => {
      const fail = (why: string) => done({ ok: false, errors: [why], summary: 'the smoke test failed' });
      const timer = setTimeout(() => {
        fail(`it took more than ${limit} s (a loop that never ends?)`);
        void thread.terminate();
      }, limit * 1000);
      thread.on('message', (m: SmokeWorkerResult) => {
        clearTimeout(timer);
        done(m.result);
      });
      thread.on('error', (err: Error) => {
        clearTimeout(timer);
        fail(err.stack ?? err.message);
      });
      thread.on('exit', (code) => {
        clearTimeout(timer);
        fail(`its thread ended (${code})`);
      });
    });
  };
}

/** A folder's bytes, all the way down. */
function dirBytes(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? dirBytes(join(dir, e.name)) : statSync(join(dir, e.name)).size;
  return n;
}
