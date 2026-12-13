import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { PreviewSample } from '../preview';

type Result = { sample: PreviewSample } | { error: string };
interface Pending {
  request: string;
  revision: string;
  image: boolean;
  finish(result: Result): void;
}
interface Session {
  account: string;
  preview: string;
  response: ServerResponse;
  valid: () => boolean;
  last: number;
  pending?: Pending;
  end(): void;
}

/** One explicitly connected Studio canvas per editor and project. Requests use a fresh challenge
 * and a short deadline. Neither an image nor a sample is retained after the request ends. */
export class PreviewSessions {
  private sessions = new Map<string, Session>();
  private key(account: string, preview: string) { return preview + ':' + account; }

  connected(account: string, preview: string) {
    return this.sessions.has(this.key(account, preview));
  }

  attach(account: string, preview: string, res: ServerResponse, valid: () => boolean) {
    const key = this.key(account, preview);
    this.sessions.get(key)?.end();
    if (this.sessions.size >= 64) {
      res.writeHead(503).end();
      return;
    }
    const session: Session = {
      account, preview, response: res, valid, last: 0,
      end: () => {
        if (this.sessions.get(key) !== session) return;
        this.sessions.delete(key);
        clearInterval(alive);
        session.pending?.finish({ error: 'Capture disconnected.' });
        if (!res.destroyed && !res.writableEnded) res.end('data: stop\n\n');
      },
    };
    const expires = Date.now() + 3600000;
    const alive = setInterval(() => {
      if (Date.now() >= expires || !valid() || !res.write(': connected\n\n')) session.end();
    }, 20000);
    this.sessions.set(key, session);
    res.once('close', session.end);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    res.write('data: connected\n\n');
  }

  close(preview?: string, account?: string) {
    for (const s of this.sessions.values()) {
      if ((!preview || s.preview === preview) && (!account || s.account === account)) s.end();
    }
  }

  async request(account: string, preview: string, revision: string, version: string, image: boolean): Promise<Result> {
    const session = this.sessions.get(this.key(account, preview));
    if (!session || !session.valid()) {
      session?.end();
      return { error: 'Open Playtest in Studio and choose Allow MCP capture on your own preview.' };
    }
    if (session.pending || Date.now() - session.last < 500) return { error: 'A capture was just requested. Try again shortly.' };
    session.last = Date.now();
    const request = randomBytes(16).toString('hex');
    return new Promise((resolve) => {
      const finish = (result: Result) => {
        clearTimeout(timer);
        session.pending = undefined;
        resolve(result);
      };
      const timer = setTimeout(() => finish({ error: 'The preview did not answer. Bring the Studio tab into view and try again.' }), 8000);
      session.pending = { request, revision, image, finish };
      if (!session.response.write('data: ' + JSON.stringify({ request, revision, version, image }) + '\n\n')) session.end();
    });
  }

  reply(account: string, preview: string, revision: string, request: string, sample?: PreviewSample, error?: string) {
    const session = this.sessions.get(this.key(account, preview));
    const pending = session?.pending;
    if (!pending || pending.request !== request || pending.revision !== revision || !session?.valid()) return false;
    if (error || !sample || pending.image !== !!sample.jpeg) pending.finish({ error: error || 'The preview could not capture this frame.' });
    else pending.finish({ sample });
    return true;
  }
}
