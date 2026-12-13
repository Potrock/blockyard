import { DatabaseSync } from 'node:sqlite';
import { DraftHistory } from '../../src/platform/host/history';
import { sourceDiff } from '../../src/platform/host/source-diff';
import { check } from './_harness';

export default function history() {
  const db = new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE drafts(preview TEXT PRIMARY KEY);
    INSERT INTO drafts VALUES ('a'), ('b');`);
  const saved = new DraftHistory(db);
  const d = { game: 'pilot', preview: 'a', revision: 'original', tested: 'original', problems: null as string | null };
  let tree = new Map<string, Uint8Array>([['notes', Buffer.from('before')], ['model', Buffer.from([0, 255, 6])]]);
  const edit = (revision: string, path: string, value: Uint8Array | null) => {
    const next = new Map(tree);
    if (value) next.set(path, value);
    else next.delete(path);
    saved.record(d.preview, d, tree, next, { revision, author: 'owner', createdAt: Date.now(), action: 'edit' });
    d.revision = revision;
    tree = next;
  };
  check(saved.list(d).versions[0]?.action === 'existing', 'migration leaves existing drafts intact');
  edit('one', 'notes', Buffer.from('after'));
  d.problems = '["Failed to build"]';
  edit('two', 'notes', null);
  d.problems = null;
  edit('three', 'new', Buffer.from('staged'));
  const original = saved.snapshot(d, tree, 'original')!;
  check(Buffer.from(original.get('notes')!).toString() === 'before' && !original.has('new'), 'multiple edits to the same path unwind once');
  check(original.get('model') === tree.get('model'), 'unchanged model stays shared');
  check(saved.list(d).versions.map((v) => v.build).join() === 'staged,staged,failed,passed', 'status captured at each save');
  check(!saved.snapshot({ ...d, preview: 'b' }, tree, 'original'), 'revisions are scoped to the draft');
  const initial = saved.list(d);
  for (let i = 0; i < initial.maxVersions + 8; i++) edit('v' + i, 'notes', Buffer.from(String(i)));
  const compact = saved.list(d);
  check(compact.versions.length === compact.maxVersions + 1 && !saved.snapshot(d, tree, 'original'), 'earliest versions pruned');
  check(Buffer.from(saved.snapshot(d, tree, 'v7')!.get('notes')!).toString() === '7', 'oldest retained save still reconstructs');
  edit('asset1', 'model', new Uint8Array(12 * 1024 * 1024));
  edit('asset2', 'model', new Uint8Array(12 * 1024 * 1024).fill(1));
  edit('asset3', 'model', new Uint8Array(12 * 1024 * 1024).fill(2));
  edit('asset4', 'model', Buffer.from('small'));
  check(saved.list(d).retainedBytes <= initial.maxBytes && !saved.snapshot(d, tree, 'asset1'), 'retention byte limit');
  check(saved.snapshot(d, tree, 'asset2')!.get('model')![4096] === 1, 'byte eviction kept the most recent versions intact');
  db.exec("DELETE FROM drafts WHERE preview='a'");
  for (const table of ['draft_versions', 'draft_changes']) check(!db.prepare('SELECT * FROM ' + table).get(), 'deletion also clears ' + table);
  db.close();

  const rows = sourceDiff('match.ts', Buffer.from('a\nb\nc\nd'), Buffer.from('a\nB\nc\nD')).lines;
  check(rows.filter((l) => l.old === null).map((l) => l.text).join() === 'B,D' && rows[3].old === 3 && rows[3].current === 3, 'line numbers for a multi-hunk diff');
  check(sourceDiff('image', undefined, Buffer.from([0])).unavailable === 'binary', 'safe binary comparison');
  check(sourceDiff('data', undefined, Buffer.from('x'.repeat(4000))).truncated, 'truncated long lines');
  check(sourceDiff('rows', undefined, Buffer.from('x\n'.repeat(5000))).lines.length <= 300, 'limited number of rows');
  check(sourceDiff('big', undefined, Buffer.alloc(600000)).unavailable === 'large', 'limited decode size');
  console.log('  retained revisions, legacy draft, isolated projects, deletion and bounded text diffs');
}
