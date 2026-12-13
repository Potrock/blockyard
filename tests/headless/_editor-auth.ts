import { auth, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientInformationMixed, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { Accounts } from '../../src/platform/host/accounts';
import { check } from './_harness';

/** Run the SDK's actual discovery, registration, PKCE and exchange through the ephemeral test server. */
export async function authorizeEditor(host: string, issuer: string, cookie: string, accounts: Accounts, owner: string) {
  const serverUrl = issuer + '/mcp';
  const fetchFn = (url: string | URL, init?: RequestInit) => {
    const u = new URL(url);
    check(u.origin === issuer, 'SDK stays on the advertised server');
    return fetch(host + u.pathname + u.search, init);
  };
  const redirectUrl = 'http://127.0.0.1:45327/callback';
  let start!: URL,
    verifier = '',
    client: OAuthClientInformationMixed | undefined,
    saved: OAuthTokens | undefined;
  const provider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: { client_name: 'Local <editor>', redirect_uris: [redirectUrl], token_endpoint_auth_method: 'none' },
    state: () => 'round trip',
    clientInformation: () => client,
    saveClientInformation: (v) => {
      client = v;
    },
    tokens: () => saved,
    saveTokens: (v) => {
      saved = v;
    },
    redirectToAuthorization: (url) => {
      start = url;
    },
    saveCodeVerifier: (v) => {
      verifier = v;
    },
    codeVerifier: () => verifier,
  };
  const challenge = (await fetch(host + '/mcp')).headers.get('www-authenticate');
  check(challenge?.includes('resource_metadata="' + issuer + '/.well-known/oauth-protected-resource/mcp"'), 'MCP advertises discovery');
  const options = { serverUrl, fetchFn };
  check((await auth(provider, options)) === 'REDIRECT' && client && verifier, 'MCP client dynamically registered');
  const client_id = client.client_id;
  const headers = { cookie, origin: issuer };
  const consent = async (url = start) => {
    const response = await fetchFn(url, { headers });
    check(response.headers.get('referrer-policy') === 'same-origin', 'consent form sends its own Origin, with no cross-site referrer');
    const html = await response.text();
    const request = /name="request" value="([\w-]{43})"/.exec(html)?.[1];
    check(request && html.includes('Local &lt;editor&gt;') && !html.includes('<editor>'), 'explicit consent with escaped app name');
    return request;
  };
  const decide = (request: string, decision = 'allow', origin = issuer, terms = '1') =>
    fetch(host + '/oauth/authorize', {
      method: 'POST',
      headers: { cookie, origin },
      redirect: 'manual',
      body: new URLSearchParams({ request, decision, terms }),
    });
  const token = (data: Record<string, string>) =>
    fetch(host + '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id, resource: serverUrl, ...data }),
    });
  for (const [key, value] of [
    ['redirect_uri', 'https://external.example/callback'],
    ['resource', issuer + '/uploads'],
    ['scope', 'studio.publish'],
    ['scope', 'studio.pack:quay:new studio.edit'],
    ['scope', 'studio.pack:quay:new offline_access'],
    ['scope', 'studio.pack:quay:unknown'],
    ['scope', 'studio.pack:Bad Name:new'],
    ['client_id', client_id + 'x'],
    ['code_challenge_method', 'plain'],
  ]) {
    const wrong = new URL(start);
    wrong.searchParams.set(key, value);
    check((await fetchFn(wrong, { headers })).status === 400, 'reject ' + key);
  }
  const guest = await (await fetchFn(start)).text();
  check(guest.includes('/auth/discord?') && !guest.includes('value="allow"'), 'sign in before approving');
  const login = /href="(\/auth\/discord\?[^"]+)"/.exec(guest)![1];
  const signIn = await fetch(host + login, { redirect: 'manual' });
  const state = new URL(signIn.headers.get('location')!).searchParams.get('state');
  const oauth = signIn.headers.getSetCookie()[0].split(';')[0];
  const realFetch = globalThis.fetch;
  try {
    // Stand in for Discord only. Sign-in must return to the exact pending request on the game server.
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input) === 'https://discord.com/api/oauth2/token') return Response.json({ access_token: 'test-only' });
      if (String(input) === 'https://discord.com/api/users/@me')
        return Response.json({ id: accounts.get(owner)!.discord, username: 'Alice' });
      if (!String(input).startsWith(host + '/')) throw Error('Unexpected request during simulated login');
      return realFetch(input, init);
    }) as typeof fetch;
    const back = await fetch(host + '/auth/discord/callback?code=test&state=' + state, { redirect: 'manual', headers: { cookie: oauth } });
    const session = back.headers
      .getSetCookie()
      .find((c) => c.startsWith('session='))!
      .split(';')[0];
    const next = back.headers.get('location')!;
    check(next.startsWith(issuer + '/oauth/authorize?request='), 'Discord returns to the game server, not a client-supplied address');
    const resumed = await fetchFn(next, { headers: { cookie: session } });
    check((await resumed.text()).includes('value="allow"'), 'Discord sign-in still requires separate consent');
    check((await fetchFn(next, { headers: { cookie: session } })).status === 400, 'sign-in continuation is single use');
  } finally {
    globalThis.fetch = realFetch;
  }
  const denied = new URL((await decide(await consent(), 'deny')).headers.get('location')!);
  check(denied.searchParams.get('error') === 'access_denied' && !denied.searchParams.has('code'), 'denial returns no code');
  check(
    (await decide(await consent(), 'allow', issuer, '')).status === 400 && !accounts.termsAccepted(owner),
    'terms require explicit acceptance',
  );
  const request = await consent();
  check((await decide(request, 'allow', 'https://other.example')).status === 400, 'approval requires same origin');
  const callback = new URL((await decide(request)).headers.get('location')!);
  const code = callback.searchParams.get('code');
  check(
    code && callback.searchParams.get('state') === 'round trip' && callback.origin === new URL(redirectUrl).origin,
    'only redirect to registered local client',
  );
  check((await decide(request)).status === 400, 'single use consent');
  const exchange = { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUrl };
  check((await token({ ...exchange, code_verifier: 'A'.repeat(43) })).status === 400, 'PKCE required');
  check((await token({ ...exchange, resource: issuer + '/uploads' })).status === 400, 'bound to MCP');
  check((await auth(provider, { ...options, authorizationCode: code })) === 'AUTHORIZED' && saved?.refresh_token, 'SDK token exchange');
  check((await token(exchange)).status === 400, 'single use code');
  // Advance only the synchronous grant checks. No other server request observes the fake clock.
  const now = Date.now;
  try {
    Date.now = () => now() + 3601_000;
    check(!accounts.editorToken(saved.access_token), 'access expires after an hour');
    Date.now = () => now() + 31 * 86400_000;
    check(!accounts.editorGrants.connections(owner).length, 'inactive grants disappear after 30 days');
    const expired = new URLSearchParams({ client_id, refresh_token: saved.refresh_token });
    check(!accounts.editorGrants.refresh(expired, () => true), 'expired refresh credentials cannot be used');
  } finally {
    Date.now = now;
  }
  const rotate = { grant_type: 'refresh_token', refresh_token: saved.refresh_token };
  const rotated = (await (await token(rotate)).json()) as OAuthTokens;
  check(
    !accounts.editorToken(saved.access_token) && accounts.editorToken(rotated.access_token)?.account.id === owner,
    'refresh replaces access',
  );
  check((await token(rotate)).status === 400 && !accounts.editorToken(rotated.access_token), 'refresh replay revokes the grant');
  const makeGrant = async () => {
    const location = (await decide(await consent())).headers.get('location')!;
    const freshCode = new URL(location).searchParams.get('code')!;
    return (await (await token({ ...exchange, code: freshCode })).json()) as OAuthTokens;
  };
  const cancelled = await makeGrant();
  await fetch(host + '/oauth/revoke', { method: 'POST', body: new URLSearchParams({ client_id, token: cancelled.access_token }) });
  check(!accounts.editorToken(cancelled.access_token), 'client can revoke its own authorization');
  const sibling = await makeGrant();
  const result = await makeGrant();
  const sessions = host + '/uploads/editor/token';
  const list = (await (await fetch(sessions, { headers })).json()) as { connections: { id: number; name: string }[] };
  check(
    list.connections.length === 2 && list.connections[0].name === 'Local <editor>' && !JSON.stringify(list).includes(sibling.access_token),
    'Studio shows authorized clients without exposing credentials',
  );
  const id = list.connections[1].id;
  const remove = (cookie: string) => fetch(sessions + '?connection=' + id, { method: 'DELETE', headers: { ...headers, cookie } });
  const stranger = accounts.fromDiscord({ id: '441111111111111111', username: 'Stranger' });
  await remove('session=' + accounts.startSession(stranger.id));
  check(accounts.editorToken(sibling.access_token), 'another user cannot revoke my connection');
  await remove(cookie);
  check(
    !accounts.editorToken(sibling.access_token) &&
      (await token({ grant_type: 'refresh_token', refresh_token: sibling.refresh_token! })).status === 400,
    'disconnect one app and its refresh token',
  );
  check(
    result.refresh_token && accounts.editorToken(result.access_token)?.publish === false && !accounts.uploadToken(result.access_token),
    'OAuth cannot publish or manage uploads',
  );
  const packAccess = async (id: string, revision = 'new') => {
    const scope = 'studio.pack:' + id + ':' + revision;
    const upload = new URL(start);
    upload.searchParams.set('scope', scope);
    const location = (await decide(await consent(upload))).headers.get('location')!;
    const code = new URL(location).searchParams.get('code')!;
    const data = (await (await token({ ...exchange, code })).json()) as OAuthTokens;
    check(data.scope === scope && data.expires_in === 300 && !data.refresh_token, 'pack grant cannot be renewed');
    try {
      Date.now = () => now() + 301_000;
      check(!accounts.editorToken(data.access_token), 'unused pack grant expires in five minutes');
    } finally {
      Date.now = now;
    }
    return data.access_token;
  };
  return { access: result.access_token, packAccess, disconnect: (key: string) => accounts.editorGrants.disconnect(client_id, key), refresh: () => token({ grant_type: 'refresh_token', refresh_token: result.refresh_token! }) };
}
