import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Accounts, Account } from './accounts';
import type { Auth } from './auth';
import { editorPermission, packPermission, type EditorRequest } from './editor-grants';
import { readBody } from './request-body';

interface Options {
  origin: string;
  dev: boolean;
  accounts: Accounts;
  auth: Auth;
  blocked(account: Account): string | null;
  terms(account: Account): { version: number; url: string } | null;
  accept(account: Account, version: number): void;
}

const scopes = ['studio.edit', 'offline_access'];
const grants = ['authorization_code', 'refresh_token'];
const resourcePath = '/.well-known/oauth-protected-resource';
const discovery = '/.well-known/oauth-authorization-server';
const paths = new Set([
  resourcePath,
  resourcePath + '/mcp',
  discovery,
  '/oauth/register',
  '/oauth/authorize',
  '/oauth/token',
  '/oauth/revoke',
]);
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

// These are native applications. Only the port can change between registration and sign-in (RFC 8252).
function callback(raw: unknown) {
  if (
    typeof raw !== 'string' ||
    raw.length > 256 ||
    !/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):[0-9]{1,5}(?:\/[A-Za-z0-9_./-]*)?$/.test(raw)
  )
    return null;
  try {
    const u = new URL(raw);
    if (!u.port || Number(u.port) < 1) return null;
    return u.hostname + u.pathname;
  } catch {
    return null;
  }
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
}
function fail(res: ServerResponse, error: string, error_description: string, status = 400) {
  json(res, status, { error, error_description });
}
function page(res: ServerResponse, body: string, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect to Blockyard Studio</title><style>
*{box-sizing:border-box}body{margin:0;background:#121416;color:#c7cbd1;display:grid;place-items:center;min-height:100svh;font:15px/1.55 system-ui,sans-serif}
main{width:min(94vw,480px);padding:clamp(20px,5vw,36px);background:#1b1d21;border:1px solid #33373e;border-radius:14px;overflow-wrap:anywhere}
header{font-weight:650;letter-spacing:1.6px;color:#94e1bb;font-size:12px}h1{font-size:25px;color:#fafafa;line-height:1.2}
a{color:#96e3c0}small,code{color:#a3aab6;font-size:13px}form{display:grid;gap:16px;margin-top:24px}
button,.action{display:inline-block;background:#98e2bd;color:#14271e;font:600 14px system-ui,sans-serif;text-decoration:none;padding:12px 20px;border:0;border-radius:6px;cursor:pointer}
button:last-child{color:inherit;background:#31353a;margin-left:10px}button:hover,.action:hover{filter:brightness(1.1)}
</style></head><body><main><header>BLOCKYARD STUDIO</header>${body}</main></body></html>`);
}
function invalid(res: ServerResponse) {
  page(res, '<h1>Start again in your editor</h1><p>This connection request is invalid or has expired.</p>', 400);
}

export class EditorOAuth {
  private readonly store;
  private readonly resource: string;
  readonly challenge: string;

  constructor(private o: Options) {
    this.store = o.accounts.editorGrants;
    this.resource = o.origin + '/mcp';
    this.challenge = `Bearer realm="Blockyard editor", resource_metadata="${o.origin}${resourcePath}/mcp", scope="studio.edit"`;
  }

  handle(req: IncomingMessage, res: ServerResponse, path: string) {
    if (!paths.has(path)) return false;
    res.removeHeader('Access-Control-Allow-Origin');
    res.setHeader('Cache-Control', 'no-store');
    // Preserve Origin on the consent form POST, while suppressing the referrer on cross-origin redirects.
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    void this.route(req, res, path).catch(() => {
      if (!res.headersSent) fail(res, 'server_error', 'Could not complete the connection.', 500);
    });
    return true;
  }

  private async route(req: IncomingMessage, res: ServerResponse, path: string) {
    const issuer = this.o.origin;
    if (req.method === 'GET') {
      if (path === discovery)
        return json(res, 200, {
          issuer,
          authorization_endpoint: issuer + '/oauth/authorize',
          token_endpoint: issuer + '/oauth/token',
          registration_endpoint: issuer + '/oauth/register',
          revocation_endpoint: issuer + '/oauth/revoke',
          response_types_supported: ['code'],
          grant_types_supported: grants,
          token_endpoint_auth_methods_supported: ['none'],
          scopes_supported: scopes,
          code_challenge_methods_supported: ['S256'],
        });
      if (path.startsWith(resourcePath))
        return json(res, 200, {
          resource: this.resource,
          authorization_servers: [issuer],
          scopes_supported: scopes,
          bearer_methods_supported: ['header'],
        });
      if (path === '/oauth/authorize') return this.start(req, res, new URL(req.url!, issuer).searchParams);
    }
    if (req.method !== 'POST' || !path.startsWith('/oauth/')) return fail(res, 'invalid_request', 'Method not allowed.', 405);
    const data = await readBody(req, 16 * 1024);
    if (!data) return fail(res, 'invalid_request', 'Request too large.', 413);
    const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (path === '/oauth/register' && type === 'application/json') return this.register(res, data.toString());
    if (type !== 'application/x-www-form-urlencoded' || path === '/oauth/register')
      return fail(res, 'invalid_request', 'Unexpected content type.', 415);
    const form = new URLSearchParams(data.toString());
    if (new Set(form.keys()).size !== form.size) return fail(res, 'invalid_request', 'Duplicate parameters.');
    if (path === '/oauth/authorize') return this.decide(req, res, form);
    if (path === '/oauth/revoke') {
      this.store.disconnect(form.get('client_id') ?? '', form.get('token') ?? '');
      return json(res, 200, {});
    }
    if (form.has('resource') && form.get('resource') !== this.resource)
      return fail(res, 'invalid_target', 'Use this server’s MCP endpoint.');
    if (!this.store.client(form.get('client_id') ?? '')) return fail(res, 'invalid_client', 'Register this client first.');
    const allowed = (id: string) => {
      const account = this.o.accounts.get(id);
      return !!account && !this.o.blocked(account) && !this.o.terms(account);
    };
    const grant = form.get('grant_type');
    if (!grant || !grants.includes(grant)) return fail(res, 'unsupported_grant_type', 'Expected an authorization code or refresh token.');
    const value = grant === 'authorization_code' ? this.store.exchange(form, allowed) : this.store.refresh(form, allowed);
    if (!value) return fail(res, 'invalid_grant', 'Sign in again from your editor.');
    json(res, 200, value);
  }

  private register(res: ServerResponse, raw: string) {
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(raw);
    } catch {
      return fail(res, 'invalid_client_metadata', 'Expected JSON.');
    }
    const uris = input?.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || uris.length > 4 || !uris.every(callback))
      return fail(res, 'invalid_redirect_uri', 'Use a local HTTP callback with a port.');
    if (input.token_endpoint_auth_method && input.token_endpoint_auth_method !== 'none')
      return fail(res, 'invalid_client_metadata', 'Only public clients with PKCE are supported.');
    const name =
      typeof input.client_name === 'string'
        ? input.client_name
            .replace(/[\p{C}]/gu, '')
            .trim()
            .slice(0, 80)
        : '';
    const client_name = name || 'Local editor';
    const client_id = this.store.register(client_name, [...new Set(uris.map((u) => callback(u)!))].sort());
    json(res, 201, {
      client_id,
      client_name,
      redirect_uris: uris,
      grant_types: grants,
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  }

  private start(req: IncomingMessage, res: ServerResponse, q: URLSearchParams) {
    const { origin, auth, dev } = this.o;
    const account = auth.who(req, origin);
    let request: EditorRequest | null;
    if (q.has('request')) {
      if (!account) return invalid(res);
      request = this.store.take(q.get('request')!);
    } else {
      const client = q.get('client_id') ?? '';
      const redirect = q.get('redirect_uri') ?? '';
      const challenge = q.get('code_challenge') ?? '';
      const state = q.get('state');
      const scope = q.get('scope')?.trim() || 'studio.edit';
      if (
        new Set(q.keys()).size !== q.size ||
        q.get('response_type') !== 'code' ||
        q.get('code_challenge_method') !== 'S256' ||
        !/^[\w-]{43}$/.test(challenge) ||
        !this.store.client(client)?.callbacks.includes(callback(redirect) ?? '') ||
        (state && state.length > 1024) ||
        (q.has('resource') && q.get('resource') !== this.resource)
      )
        return invalid(res);
      if (!editorPermission(scope) && !packPermission(scope))
        return fail(res, 'invalid_scope', 'Use studio.edit with optional offline_access, or request one private pack upload.');
      request = { client, redirect, challenge, state, scope };
    }
    if (!request) return invalid(res);
    const id = this.store.begin(request, account?.id);
    if (!id) return fail(res, 'temporarily_unavailable', 'Too many pending requests.', 503);
    const name = escape(this.store.client(request.client)!.name);
    if (!account) {
      const back = encodeURIComponent(origin + '/oauth/authorize?request=' + id);
      const url = (dev ? '/auth/dev?name=Tester&amp;' : '/auth/discord?') + 'back=' + back;
      return page(
        res,
        `<h1>Connect your editor</h1><p>Sign in to choose whether to give <b>${name}</b> access to Studio.</p>
        <a class="action" href="${url}">${dev ? 'Sign in as Tester (dev)' : 'Sign in with Discord'}</a>`,
      );
    }
    const blocked = this.o.blocked(account);
    if (blocked) return page(res, `<h1>Studio access required</h1><p>${escape(blocked)}</p>`, 403);
    const terms = this.o.terms(account);
    const pack = packPermission(request.scope);
    const title = pack ? (pack.revision ? 'Update' : 'Create') + ' private pack ' + escape(pack.id) : 'Connect ' + name;
    const action = pack ? (pack.revision ? 'Update pack' : 'Create pack') : 'Connect editor';
    const details = pack
      ? `<p><b>${name}</b> can ${pack.revision
          ? 'read the editable source and replace revision <code>' + escape(pack.revision) + '</code> of this pack'
          : 'create this pack in your private library'}. It has no access to game drafts, other packs or publishing.</p>
         <p>Access ends after a successful upload or five minutes. Copies already installed in games stay as they are.</p>`
      : `<p>This app can read your game source, create, edit and delete drafts you own, and edit shared projects. It can’t publish releases.</p>
         <p>Blockyard hosts successful builds automatically. Anyone with the preview link can play.</p>`;
    page(
      res,
      `<h1>${title}?</h1><p>Signed in as <b>${escape(account.name)}</b></p>
      ${details}
      <small>Only approve if you just started this on your own computer. The app supplies its own name. It will receive a code at <code>${escape(request.redirect)}</code>. ${pack ? '' : 'Access expires after 30 days of inactivity. '}Disconnect in Studio → Live.</small>
      <form method="post" action="/oauth/authorize"><input type="hidden" name="request" value="${id}">
      ${terms ? `<label><input type="checkbox" required name="terms" value="${terms.version}"> I agree to the <a target="_blank" rel="noopener noreferrer" href="${escape(terms.url)}">upload terms</a>.</label>` : ''}
      <div><button name="decision" value="allow">${action}</button><button name="decision" value="deny" formnovalidate>Cancel</button></div></form>`,
    );
  }

  private decide(req: IncomingMessage, res: ServerResponse, form: URLSearchParams) {
    const account = this.o.auth.who(req, this.o.origin);
    if (req.headers.origin !== this.o.origin || !account) return invalid(res);
    const p = this.store.take(form.get('request') ?? '', account.id);
    if (!p) return invalid(res);
    const url = new URL(p.redirect);
    if (p.state !== null) url.searchParams.set('state', p.state);
    if (form.get('decision') === 'allow') {
      if (this.o.blocked(account)) return invalid(res);
      const terms = this.o.terms(account);
      if (terms) {
        if (form.get('terms') !== String(terms.version)) return invalid(res);
        this.o.accept(account, terms.version);
      }
      const code = this.store.approve(p, account.id);
      if (!code) return fail(res, 'temporarily_unavailable', 'Too many pending requests.', 503);
      url.searchParams.set('code', code);
    } else url.searchParams.set('error', 'access_denied');
    res.writeHead(303, { Location: url.href }).end();
  }
}
