import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const hash = (s: string) => createHash('sha256').update(s).digest('base64url');
const secret = () => randomBytes(32).toString('base64url');
const hour = 3600;
const lifetime = 30 * 86400_000;

/** The downloadable helper can request one private library write. A new
 * pack grants no reads. Updates identify the exact snapshot being edited. */
export function packPermission(scope: string) {
  const match = /^studio\.pack:([a-z][a-z0-9-]{0,31}):(new|[a-f0-9]{24})$/.exec(scope);
  if (match) return { id: match[1], revision: match[2] === 'new' ? undefined : match[2] };
}

export function editorPermission(scope: string) {
  const scopes = scope.split(' ');
  return scopes.includes('studio.edit') && scopes.every(s => s === 'studio.edit' || s === 'offline_access');
}

export interface EditorRequest {
  client: string;
  redirect: string;
  challenge: string;
  state: string | null;
  scope: string;
}

interface Grant {
  account: string;
  client: string;
  scope: string;
}

interface Pending extends EditorRequest {
  expires: number;
  account?: string;
}

/** Public native clients. No provider credentials, reusable authorization codes or plaintext bearer tokens on disk. */
export class EditorGrants {
  private readonly registrationKey: string;
  private pending = new Map<string, Pending>();
  private codes = new Map<string, Pending>();

  constructor(private db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS editor_registration (
        id INTEGER PRIMARY KEY CHECK(id = 1), secret TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS editor_grants (
        id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        client TEXT NOT NULL, scope TEXT NOT NULL,
        access TEXT NOT NULL UNIQUE, access_until INTEGER NOT NULL,
        refresh TEXT NOT NULL UNIQUE, refresh_until INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS editor_grants_account ON editor_grants(account);
      CREATE INDEX IF NOT EXISTS editor_grants_expiry ON editor_grants(refresh_until);
      CREATE TABLE IF NOT EXISTS editor_spent (
        hash TEXT PRIMARY KEY, family INTEGER NOT NULL REFERENCES editor_grants(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS editor_spent_expiry ON editor_spent(expires);
      CREATE INDEX IF NOT EXISTS editor_spent_family ON editor_spent(family);
    `);
    db.prepare('INSERT OR IGNORE INTO editor_registration VALUES (1,?)').run(secret());
    this.registrationKey = String(db.prepare('SELECT secret FROM editor_registration WHERE id=1').get()!.secret);
  }

  // Native editors can generate new callback paths on sign-in. Sign public client metadata so
  // anonymous registrations need no storage and survive a restart without a client secret.
  private signature(data: string) {
    return createHmac('sha256', this.registrationKey).update(data).digest('base64url');
  }

  register(name: string, callbacks: string[]) {
    const data = 'byc_' + Buffer.from(JSON.stringify({ name, callbacks })).toString('base64url');
    return data + '.' + this.signature(data);
  }

  client(id: string) {
    const dot = id.lastIndexOf('.');
    if (dot < 4 || id.length - dot !== 44 || !id.startsWith('byc_')) return null;
    const signature = Buffer.from(id.slice(dot + 1));
    if (signature.length !== 43 || !timingSafeEqual(signature, Buffer.from(this.signature(id.slice(0, dot))))) return null;
    return JSON.parse(Buffer.from(id.slice(4, dot), 'base64url').toString()) as { name: string; callbacks: string[] };
  }

  connections(account: string) {
    return this.db
      .prepare('SELECT id, client, refresh_until FROM editor_grants WHERE account=? AND refresh_until>? ORDER BY id DESC')
      .all(account, Date.now())
      .map((row) => ({
        id: Number(row.id),
        name: this.client(String(row.client))?.name ?? 'Local editor',
        expires: Number(row.refresh_until),
      }));
  }

  revokeConnection(account: string, id: number) {
    return Number(this.db.prepare('DELETE FROM editor_grants WHERE account=? AND id=?').run(account, id).changes);
  }

  private save(store: Map<string, Pending>, value: Pending) {
    for (const [id, v] of store) if (v.expires <= Date.now()) store.delete(id);
    if (store.size >= 1024) return null;
    const id = secret();
    store.set(id, value);
    return id;
  }

  begin(request: EditorRequest, account?: string) {
    return this.save(this.pending, { ...request, account, expires: Date.now() + 600_000 });
  }

  take(id: string, account?: string) {
    const request = this.pending.get(id);
    if (!request || request.account !== account || request.expires <= Date.now()) return null;
    this.pending.delete(id);
    return request;
  }

  approve(request: EditorRequest, account: string) {
    return this.save(this.codes, { ...request, account, expires: Date.now() + 60_000 });
  }

  exchange(form: URLSearchParams, allowed: (id: string) => boolean) {
    const code = form.get('code') ?? '';
    const p = this.codes.get(code);
    const verifier = form.get('code_verifier') ?? '';
    if (
      !p?.account ||
      p.expires <= Date.now() ||
      p.client !== form.get('client_id') ||
      p.redirect !== form.get('redirect_uri') ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
      hash(verifier) !== p.challenge ||
      !allowed(p.account)
    )
      return null;
    this.codes.delete(code);
    return this.issue({ account: p.account, client: p.client, scope: p.scope });
  }

  refresh(form: URLSearchParams, allowed: (id: string) => boolean) {
    const client = form.get('client_id') ?? '';
    const token = hash(form.get('refresh_token') ?? '');
    const row = this.db
      .prepare('SELECT * FROM editor_grants WHERE refresh=? AND client=? AND refresh_until>?')
      .get(token, client, Date.now()) as (Grant & { id: number; refresh_until: number }) | undefined;
    if (!row) {
      // Reuse of a spent refresh token invalidates its descendants too.
      this.db
        .prepare('DELETE FROM editor_grants WHERE client=? AND id IN (SELECT family FROM editor_spent WHERE hash=? AND expires>?)')
        .run(client, token, Date.now());
      return null;
    }
    if (!editorPermission(row.scope) || !allowed(row.account)) return null;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('INSERT INTO editor_spent VALUES (?, ?, ?)').run(token, row.id, row.refresh_until);
      const value = this.issue(row, row.id);
      this.db.exec('COMMIT');
      return value;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private issue(grant: Grant, id?: number) {
    const access = 'bya_' + secret(),
      refresh = 'byr_' + secret();
    const now = Date.now();
    this.db.prepare('DELETE FROM editor_grants WHERE refresh_until<=?').run(now);
    this.db.prepare('DELETE FROM editor_spent WHERE expires<=?').run(now);
    const pack = packPermission(grant.scope);
    const seconds = pack ? 300 : hour;
    const expires = now + seconds * 1000;
    const args = [hash(access), expires, hash(refresh), pack ? expires : now + lifetime];
    if (id !== undefined) {
      this.db.prepare('UPDATE editor_grants SET access=?, access_until=?, refresh=?, refresh_until=? WHERE id=?').run(...args, id);
    } else {
      this.db
        .prepare('INSERT INTO editor_grants (access, access_until, refresh, refresh_until, account, client, scope) VALUES (?,?,?,?,?,?,?)')
        .run(...args, grant.account, grant.client, grant.scope);
    }
    return { access_token: access, token_type: 'Bearer', expires_in: seconds, ...(!pack && { refresh_token: refresh }), scope: grant.scope };
  }

  access(token: string) {
    const digest = hash(token);
    const row = this.db.prepare('SELECT account, scope FROM editor_grants WHERE access=? AND access_until>?').get(digest, Date.now());
    if (!row) return null;
    const account = String(row.account), scope = String(row.scope);
    const pack = packPermission(scope);
    if (pack) return { account, pack: { ...pack, finish: () => {
      this.db.prepare('DELETE FROM editor_grants WHERE access=?').run(digest);
    } } };
    return editorPermission(scope) ? { account, pack: undefined } : null;
  }

  disconnect(client: string, token: string) {
    const digest = hash(token);
    this.db.prepare('DELETE FROM editor_grants WHERE client=? AND (access=? OR refresh=?)').run(client, digest, digest);
  }

  revoke(account: string) {
    for (const store of [this.pending, this.codes]) {
      for (const [id, v] of store) if (v.account === account) store.delete(id);
    }
    return Number(this.db.prepare('DELETE FROM editor_grants WHERE account=?').run(account).changes);
  }
}
