import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { EditorLocation, EditorPeer } from '../studio/editor-locations';

type Seat = {
  key: string;
  account: string;
  info: EditorPeer;
  valid: () => boolean;
  preview: string;
  res: ServerResponse;
  last: number;
};

/** Studio's existing private revision stream doubles as an ephemeral collaborator list.
 * A tab can send only its own position, never source text, names or a selected range. */
export class EditorPresence {
  private seats = new Map<string, Seat>();

  join(preview: string, res: ServerResponse, account: string, name: string, valid: () => boolean) {
    const group = this.members(preview);
    if (group.length >= 32 || group.filter((s) => s.account === account).length >= 4) return;
    let slot = 0;
    while (group.some((s) => s.info.slot === slot)) slot++;
    const key = randomBytes(16).toString('hex');
    this.seats.set(key, { key, preview, res, account, valid, info: { slot, name }, last: 0 });
    res.once('close', () => {
      if (this.seats.delete(key)) this.broadcast(preview);
    });
    res.write('event: seat\ndata: ' + key + '\n\n');
    this.broadcast(preview);
  }

  private members(preview: string) {
    return [...this.seats.values()].filter((s) => s.preview === preview && !s.res.writableEnded && !s.res.destroyed);
  }

  private broadcast(preview: string, except?: string) {
    const group = this.members(preview).filter((s) => {
      if (s.valid()) return true;
      s.res.end('data: stopped\n\n');
      return false;
    });
    for (const s of group) {
      if (s.account === except) continue;
      const others = new Map<string, EditorPeer>();
      for (const p of group) if (p.account !== s.account) {
        if (!others.has(p.account) || p.info.cursor) others.set(p.account, p.info);
      }
      if (!s.res.write('event: editors\ndata: ' + JSON.stringify([...others.values()]) + '\n\n')) s.res.end();
    }
  }

  update(account: string, body: unknown, current: (preview: string, location: EditorLocation) => boolean) {
    if (!body || typeof body !== 'object') return false;
    const { key, cursor } = body as { key?: string; cursor?: EditorLocation | null };
    const seat = key && this.seats.get(key);
    if (!seat || seat.account !== account || seat.res.writableEnded || !seat.valid()) return false;
    if (cursor === null) {
      if (!seat.info.cursor) return true;
      delete seat.info.cursor;
    } else {
      if (!cursor || Date.now() - seat.last < 120) return false;
      const { path, revision, line, column } = cursor;
      if (typeof path !== 'string' || path.length > 220 || typeof revision !== 'string' ||
          !/^[0-9a-f]{24}$/.test(revision) || ![line, column].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 2097153)) return false;
      const location = { path, revision, line, column };
      if (!current(seat.preview, location)) return false;
      seat.info.cursor = location;
    }
    seat.last = Date.now();
    this.broadcast(seat.preview, account);
    return true;
  }
}
