import type { DatabaseSync } from 'node:sqlite';
import type { FileChange, SavedVersion, VersionList } from '../studio/history-model';

type Tree = Map<string, Uint8Array>;
type Entry = Pick<SavedVersion, 'revision' | 'author' | 'action' | 'createdAt'>;
type Target = { game: string; preview: string; revision: string; tested: string | null; problems: string | null };

const maxVersions = 40;
const maxBytes = 32 * 1024 * 1024;
const build = (d: Target): SavedVersion['build'] => d.revision === d.tested ? 'passed' : d.problems ? 'failed' : 'staged';
const existing = (d: Target): SavedVersion => ({
  revision: d.revision, createdAt: null, author: 'unknown', action: 'existing', build: build(d), changed: 0, examples: [],
});

export function changes(previous: Tree, current: Tree): FileChange[] {
  const out: FileChange[] = [];
  for (const [path, before] of previous) {
    const after = current.get(path);
    if (after && (after === before || Buffer.compare(after, before) === 0)) continue;
    out.push({ path, before: before.byteLength, after: after?.byteLength ?? null });
  }
  for (const [path, after] of current) {
    if (!previous.has(path)) out.push({ path, before: null, after: after.byteLength });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Newest files stay in the editor's normal table. Each older revision stores just the previous
 * bytes of changed paths, including tombstones for additions. All writes share the editor's
 * transaction. Trimming the oldest records never invalidates a more recent revision.
 */
export class DraftHistory {
  constructor(private db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS draft_versions (
        seq INTEGER PRIMARY KEY, preview TEXT NOT NULL REFERENCES drafts(preview) ON DELETE CASCADE,
        revision TEXT NOT NULL, summary TEXT NOT NULL, retained INTEGER NOT NULL DEFAULT 0,
        UNIQUE (preview, revision)
      );
      CREATE INDEX IF NOT EXISTS draft_version_order ON draft_versions(preview,seq);
      CREATE TABLE IF NOT EXISTS draft_changes (
        seq INTEGER NOT NULL REFERENCES draft_versions(seq) ON DELETE CASCADE,
        path TEXT NOT NULL, content BLOB, PRIMARY KEY(seq,path)
      ) WITHOUT ROWID;
    `);
  }

  list(d: Target): VersionList {
    const rows = this.db.prepare('SELECT summary,retained FROM draft_versions WHERE preview=? ORDER BY seq DESC').all(d.preview);
    const versions = rows.map((r) => JSON.parse(String(r.summary)) as SavedVersion);
    if (!versions.length || versions[0].revision !== d.revision) versions.unshift(existing(d));
    versions[0].build = build(d);
    return {
      game: d.game, revision: d.revision, versions,
      retainedBytes: rows.reduce((n, r) => n + Number(r.retained), 0), maxVersions, maxBytes,
    };
  }

  record(preview: string, previous: Target | null, old: Tree, tree: Tree, entry: Entry) {
    const delta = changes(old, tree);
    const insert = this.db.prepare('INSERT INTO draft_versions(preview,revision,summary) VALUES (?,?,?)');
    if (previous) {
      const row = this.db.prepare('SELECT seq,summary FROM draft_versions WHERE preview=? AND revision=?').get(preview, previous.revision);
      const version: SavedVersion = row ? JSON.parse(String(row.summary)) : existing(previous);
      version.build = build(previous);
      const summary = JSON.stringify(version);
      const seq = row ? Number(row.seq) : insert.run(preview, previous.revision, summary).lastInsertRowid;
      const put = this.db.prepare('INSERT INTO draft_changes(seq,path,content) VALUES (?,?,?)');
      let size = 0;
      for (const { path, before } of delta) {
        put.run(seq, path, old.get(path) ?? null);
        size += Buffer.byteLength(path) + (before ?? 0);
      }
      this.db.prepare('UPDATE draft_versions SET summary=?, retained=? WHERE seq=?').run(summary, size, seq);
    }
    const version: SavedVersion = { ...entry, build: 'staged', changed: delta.length, examples: delta.slice(0, 3).map((f) => f.path) };
    insert.run(preview, entry.revision, JSON.stringify(version));
    const rows = this.db.prepare('SELECT seq,retained FROM draft_versions WHERE preview=? ORDER BY seq DESC').all(preview);
    let bytes = 0;
    for (const [i, r] of rows.entries()) {
      bytes += Number(r.retained);
      if (i <= maxVersions && bytes <= maxBytes) continue;
      this.db.prepare('DELETE FROM draft_versions WHERE preview=? AND seq<=?').run(preview, r.seq);
      break;
    }
  }

  /** Use the first change to each path after the requested save. SQLite reads at most one
   * previous body per path, even if a large model has been replaced many times. */
  snapshot(d: Target, current: Tree, version: string): Tree | null {
    if (version === d.revision) return current;
    const target = this.db.prepare('SELECT seq FROM draft_versions WHERE preview=? AND revision=?').get(d.preview, version);
    if (!target) return null;
    const tree = new Map(current);
    const rows = this.db.prepare(`
      SELECT c.path, c.content FROM draft_changes c JOIN (
        SELECT path, MIN(v.seq) AS first_change
        FROM draft_versions v JOIN draft_changes delta ON v.seq=delta.seq
        WHERE v.preview=? AND v.seq>=? GROUP BY path
      ) original ON c.seq=original.first_change AND c.path=original.path`);
    for (const row of rows.iterate(d.preview, target.seq)) {
      const path = String(row.path);
      if (row.content === null) tree.delete(path);
      else tree.set(path, row.content as Uint8Array);
    }
    return tree;
  }
}
