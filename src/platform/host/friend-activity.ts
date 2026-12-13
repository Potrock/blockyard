import type { DatabaseSync } from 'node:sqlite';
import { PREVIEW_ID } from '../package/link';

/** Only the preference is durable. A socket is either browsing or actually playing
 * in a public room. The server supplies the game and shard, never a client payload. */
export class FriendActivity {
  private entries = new Map<string, Set<{ game?: string; shard?: number }>>();
  constructor(private db: DatabaseSync, private changed: (id: string) => void) {
    db.exec('CREATE TABLE IF NOT EXISTS friend_activity (account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE)');
  }

  shares(id: string) {
    return !!this.db.prepare('SELECT 1 FROM friend_activity WHERE account=?').get(id);
  }

  share(id: string, enabled: boolean) {
    const sql = enabled ? 'INSERT OR IGNORE INTO friend_activity VALUES (?)' : 'DELETE FROM friend_activity WHERE account=?';
    if (this.db.prepare(sql).run(id).changes) this.notify(id);
  }

  private notify(id: string) {
    const friends = this.db.prepare(`SELECT a.target AS friend FROM relationships a
      JOIN relationships b ON a.target=b.sender AND b.target=a.sender
      WHERE a.sender=? AND a.state='friend' AND b.state='friend'`);
    for (const row of friends.all(id)) this.changed(String(row.friend));
  }

  private current(id: string) {
    const open = this.entries.get(id);
    if (!open?.size) return;
    let last: {game?: string; shard?: number} = {};
    for (const entry of open) if (entry.game) last = entry;
    return last;
  }

  private update(id: string, change: () => void) {
    const before = this.current(id);
    change();
    const after = this.current(id);
    if ((!!before !== !!after || before?.game !== after?.game || before?.shard !== after?.shard) && this.shares(id)) this.notify(id);
  }

  /** One cleanup per open connection, so leaving a second tab cannot mark a player offline. */
  connect(id: string, game?: string, shard = 0) {
    if (game !== undefined && (!game || PREVIEW_ID.test(game) || !Number.isSafeInteger(shard) || shard < 1)) return () => {};
    const entry = game ? { game, shard } : {};
    const open = this.entries.get(id) ?? new Set();
    this.update(id, () => {
      open.add(entry);
      this.entries.set(id, open);
    });
    return () => {
      if (this.entries.get(id) !== open) return;
      this.update(id, () => {
        open.delete(entry);
        if (!open.size) this.entries.delete(id);
      });
    };
  }

  /** Both directions of the friendship and the current preference must still exist. */
  visibleTo(viewer: string) {
    const shared = this.db.prepare(`SELECT a.target AS friend FROM relationships a
      JOIN relationships b ON a.target=b.sender AND b.target=a.sender
      JOIN friend_activity p ON p.account=a.target
      WHERE a.sender=? AND a.state='friend' AND b.state='friend'`);
    const visible = new Map<string, {game?: string; shard?: number}>();
    for (const { friend } of shared.all(viewer)) {
      const entry = this.current(String(friend));
      if (entry) visible.set(String(friend), entry);
    }
    return visible;
  }

  forget(id: string) {
    if (this.entries.delete(id)) this.notify(id);
  }
}
