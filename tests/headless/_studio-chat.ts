import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { StudioChatEvent } from '../../src/platform/studio-chat';
import { check } from './_harness';

type Call = (name: string, args: object, fail?: boolean, client?: Client) => Promise<Record<string, unknown>>;

function messages(stream: ReadableStreamDefaultReader<string>) {
  let buffer = '';
  return async function receive(): Promise<StudioChatEvent> {
    while (!buffer.includes('\n\n')) {
      const { value, done } = await stream.read();
      if (done) throw Error('chat closed before event');
      buffer += value;
    }
    const at = buffer.indexOf('\n\n');
    const event = buffer.slice(0, at);
    buffer = buffer.slice(at + 2);
    return JSON.parse(event.replace(/^data: /, ''));
  };
}

/** An actual browser cookie, event stream and two separately authorized MCP clients. */
export async function studioChat(
  host: string,
  game: string,
  revision: string,
  cookie: string,
  origin: string,
  token: string,
  call: Call,
  other: Client,
) {
  const url = host + '/uploads/editor/chat?game=' + game;
  const denied = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  check(denied.status === 401, 'MCP does not create a web chat');
  check((await fetch(url, { headers: { cookie, origin: 'null' } })).status === 403, 'untrusted game frame cannot attach');
  const signal = AbortSignal.timeout(10_000);
  const opened = await fetch(url, { headers: { cookie, origin }, signal });
  check(opened.status === 200, 'website chat connected');
  const input = opened.body!.pipeThrough(new TextDecoderStream()).getReader();
  const receive = messages(input);
  const event = await receive();
  check(event.type === 'open', 'new chat session');
  const session = event.session;
  const web = async (tool: string, args: object) =>
    fetch(host + '/uploads/editor', {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, arguments: { game, session, ...args } }),
    });
  const request = '3'.repeat(32);
  const selection = { kind: 'source', path: 'server.ts', from: 3, to: 5 };
  const turn = { request, message: 'Give the event a clearer label.', selection, revision };
  try {
    check((await web('studio_reply', turn)).status === 404, 'browser cannot impersonate assistant');
    check((await web('chat_send', { ...turn, revision: '4'.repeat(24) })).status === 409, 'stale request rejected');
    check(
      (await web('chat_send', { ...turn, selection: { ...selection, path: 'missing.ts' } })).status === 400,
      'unsaved context rejected',
    );
    const wait = call('studio_next', { session, waitSeconds: 4 });
    check((await receive()).type === 'listening', 'web tab knows a client is waiting');
    check((await call('studio_next', { session })).status === 'busy', 'no second consumer');
    check((await call('studio_next', { session }, false, other)).status === 'closed', 'private to this editor');
    check((await web('chat_send', turn)).ok, 'submit once');
    const message = await wait;
    check(
      message.status === 'request' &&
        message.revision === revision &&
        message.message === turn.message &&
        message.request === request &&
        (message.selection as typeof selection).from === 3,
      'request and saved location',
    );
    check((await receive()).type === 'received', 'delivery confirmed');
    check((await web('chat_send', turn)).status === 409, 'only one active request');
    await call('studio_reply', { session, request, message: 'Not my session' }, true, other);
    await call('studio_reply', { session, request: '0'.repeat(32), message: 'Not this request' }, true);
    await call('studio_reply', { session, request, message: 'Reading the scene.', progress: true });
    const progress = await receive();
    check(progress.type === 'reply' && progress.progress && progress.request === request, 'progress report');
    await call('studio_reply', { session, request, message: 'Which team?\n\n<untrusted text>' });
    const reply = await receive();
    check(
      reply.type === 'reply' && !reply.progress && reply.revision === revision && reply.message === 'Which team?\n\n<untrusted text>',
      'multiline final reply',
    );
    await call('studio_reply', { session, request, message: 'duplicate' }, true);
    const next = 'b'.repeat(32);
    check((await web('chat_send', { ...turn, request: next })).ok, 'send before the next poll');
    check((await call('studio_next', { session, waitSeconds: 0 })).request === next, 'deliver queued message');
    check((await receive()).type === 'received', 'queued delivery confirmed');
    check((await web('chat_cancel', { request: next })).ok, 'cancel the turn');
    await call('studio_reply', { session, request: next, message: 'late' }, true);
    check((await call('studio_next', { session, waitSeconds: 0 })).status === 'idle', 'cancelled message never replayed');
    const review = 'c'.repeat(32);
    const keyArgs = { session, request: review, revision };
    check((await web('chat_send', { ...turn, request: review, propose: true })).ok, 'request a proposal');
    check((await call('studio_next', { session })).propose === true, 'client gets the review preference');
    check((await receive()).type === 'received', 'review request delivered');
    const proposed = {
      ...keyArgs,
      message: 'Add a bench.',
      scene: { objects: [{ op: 'add', object: { id: 'bench', asset: 'Bench Tall Orchard', x: -2, y: 70, z: 1 } }] },
    };
    await call('studio_propose', proposed, true, other);
    await call(
      'studio_propose',
      { ...keyArgs, message: 'bad', edits: [{ op: 'write', path: 'bad.bin', encoding: 'base64', content: 'AAE=' }] },
      true,
    );
    await call('studio_propose', { ...proposed, edits: [{ op: 'delete', path: 'meta.ts' }] }, true);
    const failure = await call(
      'studio_propose',
      { ...proposed, test: { steps: [{ ticks: 30 }], checks: [{ metric: 'distance', max: -1 }] } },
      true,
    );
    check(failure.checks !== undefined, 'test failures can be corrected before showing a proposal');
    check((await call('studio_propose', proposed)).status === 'proposed', 'proposal staged');
    const card = await receive();
    check(card.type === 'proposal' && card.files === 2 && card.request === review, 'generated scene and source for review');
    check(card.test.distances.length === 2 && card.test.ticks === 60, 'default two-player proposal check');
    await call('studio_propose', proposed, true);
    await call('studio_reply', { session, request: review, message: 'second reply' }, true);
    await call('chat_apply', keyArgs, true);
    check((await call('list_files', {})).revision === revision, 'proposal does not edit the draft');
    const comparison = (await (await web('chat_review', keyArgs)).json()) as { files: { before: string; after: string }[] };
    check(
      comparison.files.length === 2 &&
        comparison.files.every((f) => !f.before.includes('Bench Tall Orchard') && f.after.includes('Bench Tall Orchard')),
      'review exact contents',
    );
    check((await web('chat_apply', { ...keyArgs, edits: [] })).status === 400, 'cannot inject edits at approval');
    check((await web('chat_cancel', { request: review })).ok, 'decline review');
    check((await web('chat_apply', keyArgs)).status === 409, 'cannot apply a declined proposal');
    check((await call('list_files', {})).revision === revision, 'decline keeps the same revision');
    {
      const chosen = {
        revision,
        title: 'Keep both paths open',
        plan: {
          players: 2,
          steps: [{ ticks: 12 }, { ticks: 31, inputs: [{ keys: ['KeyW'] }, { keys: ['KeyD'] }] }],
          checks: [
            { metric: 'alive', player: 1, step: 1, min: 1 },
            { metric: 'distance', player: 2, min: 1 },
          ],
        },
      };
      const test = await call('save_playtest', chosen);
      const savedTest = { id: test.id, testRevision: test.testRevision };
      const request = 'd'.repeat(32);
      const ask = { ...turn, request, propose: true, selection: { kind: 'test', savedTest, step: 2 } };
      check(
        (await web('chat_send', { ...ask, selection: { ...ask.selection, step: 3 } })).status === 409,
        'cannot attach a nonexistent checkpoint',
      );
      check((await web('chat_send', ask)).ok, 'attach a private test');
      const remote = await call('studio_next', { session });
      check((remote.selection as typeof ask.selection)?.savedTest?.id === test.id, 'test ref reaches assistant');
      check((await receive()).type === 'received', 'test request delivered');
      await call('studio_propose', { ...proposed, request, test: { steps: [{ ticks: 1 }] } }, true);
      check((await call('studio_propose', { ...proposed, request })).status === 'proposed', 'proposal reruns the requested test');
      const gated = await receive();
      check(
        gated.type === 'proposal' &&
          gated.test.ticks === 43 &&
          gated.test.savedTest?.title === chosen.title &&
          gated.test.checks[0].tick === 12,
        'selected plan ran unchanged',
      );
      const changed = await call('save_playtest', { ...chosen, title: 'Paths v2', savedTest });
      check((await web('chat_apply', { ...keyArgs, request })).status === 409, 'changed check invalidates a pending proposal');
      check((await web('chat_cancel', { request })).ok, 'can still decline');
      await call('delete_playtest', { revision, savedTest: { id: test.id, testRevision: changed.testRevision } });
    }
    const pending = call('studio_next', { session, waitSeconds: 5 });
    check((await receive()).type === 'listening', 'client can wait again');
    await input.cancel();
    check((await pending).status === 'closed', 'leaving Studio ends a pending wait');
    check((await web('chat_send', turn)).status === 409, 'stale Studio session cannot be reused');
    const again = await fetch(url, { headers: { cookie, origin }, signal });
    const reader = again.body!.pipeThrough(new TextDecoderStream()).getReader();
    const fresh = await messages(reader)();
    check(fresh.type === 'open', 'new chat attached');
    const key = fresh.session;
    check((await web('chat_send', { ...turn, session: key })).ok, 'new tab queues a request');
    check((await web('chat_disconnect', { session: key })).ok, 'explicit disconnect acknowledged');
    check((await call('studio_next', { session: key, waitSeconds: 0 })).status === 'closed', 'disconnect discards queued work immediately');
    await reader.cancel();
  } finally {
    await input.cancel().catch(() => {});
  }
}
