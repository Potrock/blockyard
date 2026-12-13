import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { countTicks, planProblem } from '../studio/playtest-checks';
import type { TestPlan, TestRef, TestSummary, SavedTest, TestList } from '../studio/playtest-model';
import { DraftError } from './draft-error';

const token = () => randomBytes(12).toString('hex');
const maxTests = 24;
const conflict = () => new DraftError('This test changed. Reload the saved tests before continuing.', 409);

export function checkPlan(plan: TestPlan) {
  const problem = planProblem(plan);
  if (problem) throw new DraftError(problem);
}

/** Only the private draft owns tests. They never enter a game's zip, the build
 * cache, play links, remixes or saved worlds. The live project's revision and
 * testRevision protect different edits. Editing a test doesn't restart a room. */
export class TestPlans {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS draft_tests (
      preview TEXT NOT NULL REFERENCES drafts(preview) ON DELETE CASCADE,
      id TEXT NOT NULL, version TEXT NOT NULL, title TEXT NOT NULL,
      players INTEGER NOT NULL, ticks INTEGER NOT NULL, steps INTEGER NOT NULL,
      checks INTEGER NOT NULL, plan TEXT NOT NULL,
      PRIMARY KEY(preview, id)
    )`);
  }

  private get(preview: string, id: string): SavedTest {
    const row = this.db
      .prepare(
        `SELECT id, version AS testRevision, title, players, ticks, steps, checks, plan
      FROM draft_tests WHERE preview=? AND id=?`,
      )
      .get(preview, id) as unknown as (TestSummary & { plan: string }) | undefined;
    if (!row) throw new DraftError('No such test in this project. Reload the saved tests.', 404);
    return { ...row, plan: JSON.parse(row.plan) as TestPlan };
  }

  list(preview: string, revision: string, id?: string): TestList {
    const tests = this.db
      .prepare(
        `SELECT id, version AS testRevision, title, players, ticks, steps, checks FROM draft_tests
      WHERE preview=? ORDER BY title COLLATE NOCASE, id`,
      )
      .all(preview) as unknown as TestSummary[];
    return { revision, tests, ...(id && { test: this.get(preview, id) }) };
  }

  read(preview: string, ref: TestRef) {
    const test = this.get(preview, ref.id);
    if (test.testRevision !== ref.testRevision) throw conflict();
    return test;
  }

  save(preview: string, title: string, plan: TestPlan, ref?: TestRef): SavedTest {
    checkPlan(plan);
    const encoded = JSON.stringify(plan);
    if (Buffer.byteLength(encoded) > 48 * 1024) throw new DraftError('A test must fit in 48 KB. Shorten labels or use fewer keys.');
    const values = [token(), title, plan.players, countTicks(plan.steps), plan.steps.length, plan.checks?.length ?? 0, encoded];
    const id = ref?.id ?? token();
    if (ref) {
      const result = this.db
        .prepare(
          `UPDATE draft_tests SET version=?, title=?, players=?, ticks=?, steps=?, checks=?, plan=?
        WHERE preview=? AND id=? AND version=?`,
        )
        .run(...values, preview, id, ref.testRevision);
      if (!result.changes) throw conflict();
    } else {
      const result = this.db
        .prepare(
          `INSERT INTO draft_tests (version,title,players,ticks,steps,checks,plan,preview,id)
        SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM draft_tests WHERE preview=?)<?`,
        )
        .run(...values, preview, id, preview, maxTests);
      if (!result.changes)
        throw new DraftError('A draft can have up to ' + maxTests + ' tests. Update an existing test or delete one first.');
    }
    return this.get(preview, id);
  }

  delete(preview: string, ref: TestRef) {
    const result = this.db.prepare('DELETE FROM draft_tests WHERE preview=? AND id=? AND version=?').run(preview, ref.id, ref.testRevision);
    if (!result.changes) throw conflict();
    return { removed: ref.id };
  }
}
