import assert from 'node:assert/strict';
import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Exercise the URL from Studio through discovery, registration, browser
// consent, exchange and actual requests. Only the test account and loopback
// server exist for this run. Nothing is written to a CLI profile.
export async function linkEditor({ page, origin, site, endpoint }) {
  const serverUrl = new URL(endpoint);
  assert.equal(serverUrl.origin, origin);
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const redirectUrl = site + '/callback';
  const fetchFn = (url, init) => {
    assert.equal(new URL(url).origin, origin);
    return fetch(url, init);
  };
  let verifier, registration, tokens, consent;
  const provider = {
    redirectUrl,
    clientMetadata: {
      client_name: 'Studio check',
      redirect_uris: [redirectUrl],
      token_endpoint_auth_method: 'none',
    },
    state: () => 'editor-check',
    clientInformation: () => registration,
    saveClientInformation: (v) => {
      registration = v;
    },
    tokens: () => tokens,
    saveTokens: (v) => {
      tokens = v;
    },
    redirectToAuthorization: (url) => {
      consent = url;
    },
    saveCodeVerifier: (v) => {
      verifier = v;
    },
    codeVerifier: () => verifier,
  };
  const options = { serverUrl, fetchFn };
  assert.equal(await auth(provider, options), 'REDIRECT');
  assert.equal(consent.origin, origin);
  const popup = await page.context().newPage();
  let code;
  try {
    await popup.route(redirectUrl + '?*', (r) => r.fulfill({ status: 200, body: 'Connected' }));
    const response = await popup.goto(consent.href);
    assert.equal(response.status(), 200, 'Studio must accept the focused authorization request');
    const callback = popup.waitForURL(redirectUrl + '?*', { timeout: 5000 });
    await popup.getByRole('button', { name: 'Connect editor' }).click({ timeout: 5000 });
    await callback;
    const params = new URL(popup.url()).searchParams;
    assert.equal(params.get('state'), 'editor-check');
    code = params.get('code');
    assert(code);
  } finally {
    await popup.close();
  }
  assert.equal(await auth(provider, { ...options, authorizationCode: code }), 'AUTHORIZED');
  assert(tokens.access_token && tokens.refresh_token);
  const client = new Client({ name: 'Studio check', version: '1.0' });
  await client.connect(new StreamableHTTPClientTransport(serverUrl, { authProvider: provider, fetch: fetchFn }));
  const tools = (await client.listTools()).tools.map((t) => t.name);
  return {
    tools,
    async call(name, args = {}) {
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, name + ' failed');
      return { ...result.structuredContent, image: result.content.find((c) => c.type === 'image') };
    },
    close: () => client.close(),
  };
}
