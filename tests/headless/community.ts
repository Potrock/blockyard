import { Accounts, type Account } from '../../src/platform/host/accounts';
import { serve } from '../../src/platform/host/server';
import { voiceServers } from '../../src/platform/host/community';
import { GameLibrary } from '../../src/platform/host/library';
import type { CommunityState, Destination, SocialSummary, VoiceState } from '../../src/platform/community';
import { buildGame } from '../../src/platform/package/build';
import { smokeTest } from '../../src/platform/host/packaged';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archive, starter } from '../../src/platform/studio/project';
import { check } from './_harness';

export default async function community() {
  check(!voiceServers({}).length, 'no default third-party voice traffic');
  const ice = voiceServers(
    { VOICE_STUN_URL: 'stun:test.invalid', VOICE_TURN_URL: 'turns:test.invalid', VOICE_TURN_SECRET: 'private signing key' },
    2000,
  );
  check(
    ice.length === 2 &&
      ice[1].username?.startsWith('3602:') &&
      ice[1].credential?.length === 28 &&
      !JSON.stringify(ice).includes('private signing key'),
    'temporary relay credentials',
  );
  const accounts = Accounts.open(':memory:');
  const user = (username: string) => accounts.fromDiscord({ id: 'dev:' + username, username });
  const alice = user('Alice'),
    bob = user('Bob'),
    eve = user('Eve');
  const root = mkdtempSync(join(tmpdir(), 'blockyard-social-'));
  const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
  const lib = GameLibrary.open({
    root,
    publicUrl: 'http://localhost',
    platform: 'test',
    taken: () => false,
    build: (folder, out, id) => buildGame(folder, { out, id }),
    smoke: (dir) => smokeTest(dir, wasm, { seconds: 1 }),
  });
  const origin = 'https://blockyard.example';
  const server = await serve({ games: [], accounts, port: 0, sites: [origin], wasm, log: () => {} });
  const url = 'http://localhost:' + server.port + '/community';
  const c = accounts.community;
  const act = (a: Account, action: string, details: object = {}) =>
    c.act(a, { action, ...details }, { game: (id) => lib.definition(id), privateRooms: true, library: lib }) as CommunityState;
  function rejects(fn: () => unknown, name: string) {
    try {
      fn();
    } catch {
      return;
    }
    throw Error('Expected refusal: ' + name);
  }
  try {
    const p = starter('jumps'),
      game = p.id;
    const res = await lib.upload(await archive(p), alice.id, game, () => null);
    check(res.ok, 'test game uploaded');
    const listing = { game, kind: 'pass', sku: 'gold', title: 'Golden member', price: 20 };
    rejects(() => act(alice, 'list', listing), 'unapproved game');
    lib.setHome(game, 'approved');
    rejects(() => act(eve, 'list', listing), 'non-owner listing');
    rejects(() => act(bob, 'profile', { target: 'Alice' }), 'private profile');
    act(alice, 'visibility', { enabled: true });
    check(!!act(bob, 'profile', { target: 'Alice' }), 'public profile');
    const headers = { origin, cookie: 'session=' + accounts.startSession(alice.id), accept: 'text/event-stream' };
    check((await fetch(url, { headers: { ...headers, origin: 'https://elsewhere.invalid' } })).status === 403, 'off-site stream denied');
    check((await fetch(url, { headers: { origin } })).status === 403, 'no anonymous social data');
    const feed = await fetch(url, { headers, signal: AbortSignal.timeout(4000) });
    check(feed.ok, 'signed-in updates');
    const events = feed.body!.getReader();
    await events.read();
    const sent = await fetch(url, {
      method: 'POST',
      headers: { origin, cookie: 'session=' + accounts.startSession(bob.id), 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'friend', target: 'Alice' }),
    });
    check(
      sent.ok && new TextDecoder().decode((await events.read()).value).trim() === 'data: changed',
      'request prompts an anonymous refresh signal',
    );
    await events.cancel();
    check(act(alice, 'friend', { target: 'Bob' }).friends.length === 1, 'mutual friendship');
    const summary = (a: Account) => act(a, 'summary') as unknown as SocialSummary;
    const follow = (a: Account) => act(a, 'follow', { target: alice.id, game }) as unknown as Destination;
    const hub = c.activity.connect(alice.id);
    const second = c.activity.connect(alice.id);
    check(!act(bob, 'view').friends[0].online && !summary(bob).online, 'public profile does not opt into presence');
    act(alice, 'activity', { enabled: true });
    hub();
    check(summary(bob).online === 1 && !summary(eve).online && !summary(bob).playing, 'a mutual friend is still in the hub on another tab');
    second();
    c.activity.connect(alice.id, game, 0);
    c.activity.connect(alice.id, 'live-' + 'f'.repeat(24), 1);
    check(!summary(bob).online, 'private rooms and Studio previews do not advertise themselves');
    const leave = c.activity.connect(alice.id, game, 3);
    const visible = act(bob, 'view').friends[0];
    check(visible.playing?.available && visible.playing.game === game && follow(bob).shard === 3, 'join a public copy');
    rejects(() => follow(eve), 'only accepted friends can join');
    rejects(() => act(bob, 'follow', { target: alice.id, game: 'stale' }), 'stale game selection');
    rejects(() => c.act(bob, { action: 'follow', target: alice.id, game }, {
      library: lib, game: (id) => lib.definition(id), privateRooms: true, canJoin: () => false,
    }), 'full room');
    lib.setHome(game, null);
    check(!summary(bob).playing, 'unlisting is immediate');
    rejects(() => follow(bob), 'unlisted game');
    lib.setHome(game, 'approved');
    act(alice, 'activity', { enabled: false });
    rejects(() => follow(bob), 'sharing turned off mid-game');
    act(alice, 'activity', { enabled: true });
    leave();
    rejects(() => follow(bob), 'disconnected');
    const code = act(alice, 'party', { game }).party!.code;
    act(alice, 'invite', { target: 'Bob' });
    const invited = act(bob, 'view');
    check(
      invited.rooms.includes(game) && invited.invited?.from.id === alice.id && !('code' in invited.invited),
      'invite hides code until accepted',
    );
    rejects(() => act(eve, 'join'), 'uninvited join');
    check(act(bob, 'join').party?.code === code, 'party room shared');
    const visit = (a: Account) => act(a, 'visit', { game }) as unknown as Destination;
    check(visit(bob).room === code && !JSON.stringify(summary(bob)).includes(code), 'party link available only in a member visit');
    rejects(() => visit(eve), 'non-member visit');
    const other = { ...lib.definition(game)!, id: 'other', instances: true };
    const move = (a: Account, next: string) => c.act(a, { action: 'move', game: next }, {
      game: (id) => id === other.id ? other : lib.definition(id), privateRooms: true, library: lib,
    }) as CommunityState;
    rejects(() => move(bob, other.id), 'only leader can move a party');
    const changed = move(alice, other.id).party!;
    check(changed.members.length === 2 && changed.code !== code && summary(bob).party?.game === 'other', 'party stays together with a fresh code');
    rejects(() => visit(bob), 'old party destination');
    move(alice, game);
    rejects(() => act(alice, 'signal', { target: bob.id, description: { type: 'offer', sdp: 'demo' } }), 'voice before consent');
    act(bob, 'voice');
    act(alice, 'voice');
    act(alice, 'signal', { target: bob.id, description: { type: 'offer', sdp: 'demo' } });
    check((act(bob, 'voice') as unknown as VoiceState).messages[0].from === alice.id, 'consenting voice signaling');
    const playing = c.activity.connect(alice.id, game, 1);
    act(bob, 'block', { target: 'Alice' });
    rejects(() => follow(bob), 'block immediately hides current room');
    playing();
    check(!act(bob, 'view').party && !act(alice, 'view').friends.length, 'blocking leaves the party');
    rejects(() => act(alice, 'friend', { target: 'Bob' }), 'block');
    act(alice, 'leave');
    check(act(alice, 'match', { game }).queue === game && act(bob, 'match', { game }).queue === game, 'blocked players never paired');
    check(act(eve, 'match', { game }).party?.members.length === 2, 'matchmaking');
    rejects(() => act(eve, 'voice'), 'no voice with matched strangers');
    act(alice, 'list', listing);
    const target = game + ':pass:gold';
    rejects(() => act(bob, 'buy', { target, price: 1 }), 'stale or altered price');
    check(act(bob, 'buy', { target, price: 20 }).credits === 80 && c.passes(bob.id, game)[0] === 'gold', 'pass granted');
    rejects(() => act(bob, 'buy', { target, price: 20 }), 'duplicate debit');
    check(act(alice, 'view').earnings === 20, 'seller paid once');
    act(alice, 'list', { ...listing, kind: 'experience' });
    check(!c.allowed(undefined, game, lib) && !c.allowed(bob.id, game, lib) && c.allowed(alice.id, game, lib), 'admission enforcement');
    act(bob, 'buy', { target: game + ':experience:entry', price: 20 });
    check(c.allowed(bob.id, game, lib), 'purchased access');
    act(alice, 'list', { ...listing, kind: 'cosmetic', sku: 'badge', price: 100 });
    rejects(() => act(bob, 'buy', { target: game + ':cosmetic:badge', price: 100 }), 'insufficient credits');
    check(!accounts.owned(bob.id)[game + ':badge'], 'rollback removes cosmetic');
    act(alice, 'list', { ...listing, kind: 'cosmetic', sku: 'badge' });
    act(bob, 'buy', { target: game + ':cosmetic:badge', price: 20 });
    check(!!accounts.owned(bob.id)[game + ':badge'], 'locker credit');
    const pieces = [{ id: 'crate', asset: 'Crate Tall Coast', x: 3, y: 70, z: 0, scale: 1, yaw: 0, components: [] }];
    act(alice, 'list', { ...listing, kind: 'asset', pieces });
    const pack = { target: game + ':asset:gold' };
    check(
      act(bob, 'buy', { ...pack, price: 20 }).receipts.some((r) => r.download),
      'scene pack delivered',
    );
    rejects(() => act(eve, 'download', pack), 'scene unavailable without receipt');
    accounts.delete(alice.id);
    check(
      (act(bob, 'download', pack) as unknown as { pieces: typeof pieces }).pieces[0].id === 'crate',
      'scene available after creator leaves',
    );
    check(act(bob, 'view').receipts.length === 4, 'buyer receipts retained');
  } finally {
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
}
