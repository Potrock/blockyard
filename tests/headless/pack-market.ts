import { throws } from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetGuide } from '../../src/platform/api/asset-guide';
import { readAssetPack } from '../../src/platform/api/asset-pack';
import { Accounts } from '../../src/platform/host/accounts';
import { GameLibrary } from '../../src/platform/host/library';
import { archive, starter } from '../../src/platform/studio/project';
import { buildGame } from '../../src/platform/package/build';
import { smokeTest } from '../../src/platform/host/packaged';
import type { CommunityState } from '../../src/platform/community';
import { check } from './_harness';

export default async function packMarket() {
  const dir = mkdtempSync(join(tmpdir(), 'by-market-'));
  const accounts = Accounts.open(join(dir, 'accounts.sqlite'));
  const [alice, bob, eve] = ['Deck', 'Port', 'Cove'].map((u) => accounts.fromDiscord({ id: u, username: u }));
  const shop = accounts.community.packs;
  const root = join(dir, 'games');
  const game = 'pack-trial';
  const lib = GameLibrary.open({
    root,
    publicUrl: 'http://localhost',
    platform: 'test',
    taken: () => false,
    build: (folder, out, id) => buildGame(folder, { out, id }),
    smoke: (folder) => smokeTest(folder, readFileSync('engine/pkg/voxel_engine_bg.wasm'), { seconds: 0.5 }),
  });
  try {
    const pack = assetGuide('wild').pack;
    const offer = { price: 40, game, description: 'In the wild', confirmRights: true } as const;
    const owner = () =>
      accounts.community.act(
        alice,
        { action: 'view' },
        { game: (id) => lib.definition(id), privateRooms: true, library: lib },
      ) as CommunityState;
    throws(() => shop.publish(alice.id, pack, offer, lib), /approved/);
    check((await lib.upload(await archive(starter('jumps')), alice.id, game, () => null)).ok, 'test game');
    lib.setHome(game, 'approved');
    throws(() => shop.publish(eve.id, pack, offer, lib), /approved/);
    const original = shop.publish(alice.id, pack, offer, lib);
    const ticket = { listing: original.listing, version: original.version };
    const items = shop.browse(bob.id, { covers: true }, lib);
    check(shop.browse(bob.id, { search: 'assetS' }, lib).packs.length === 0, 'pack search skips internal field names');
    check(shop.browse(bob.id, { search: pack.assets[0].name.toUpperCase() }, lib).packs.length === 1, 'case insensitive prop search');
    check(items.balance === 100 && items.packs[0].cover?.startsWith('iVBOR') && !items.packs[0].owned, 'public card without private data');
    throws(() => shop.publish(alice.id, pack, offer, lib), /changed/);
    throws(() => shop.copy(bob.id, ticket, lib), /before copying/);
    throws(() => shop.acquire(bob.id, ticket, lib), /Confirm/);
    throws(() => shop.acquire(bob.id, ticket, lib, 37), /Price/);
    check(shop.acquire(bob.id, ticket, lib, 40).balance === 60, 'exact price');
    check(shop.acquire(bob.id, ticket, lib, 40).spent === 0 && owner().earnings === 40, 'retry does not spend twice');
    check(shop.copy(bob.id, ticket, lib).pack.name === pack.name, 'purchased release available');
    const newer = shop.publish(alice.id, { ...pack, name: 'Updated pack' }, { ...offer, previous: ticket.version, price: 145 }, lib);
    check(newer.number === 2 && newer.listing === ticket.listing && newer.version !== ticket.version, 'pinned version and stable listing');
    throws(() => shop.acquire(eve.id, ticket, lib, 40), /unavailable/);
    throws(() => shop.acquire(eve.id, newer, lib, 145), /credits/);
    check(
      shop.acquire(bob.id, newer, lib).balance === 60 && shop.copy(bob.id, newer, lib).pack.name === 'Updated pack',
      'free updates for buyers',
    );
    check(shop.copy(bob.id, ticket, lib).pack.name === pack.name, 'original stays pinned');
    const owned = () => shop.browse(bob.id, { scope: 'owned' }, lib).packs;
    check(owned()[0].version === ticket.version && owned()[0].newer, 'owned tab exposes available updates');
    lib.setHome(game, null);
    check(!shop.browse(eve.id, {}, lib).packs.length && owned().length === 1, 'loss of sponsorship hides the listing only');
    lib.setHome(game, 'approved');
    accounts.ban(alice.id, true, 'test');
    check(!shop.browse(eve.id, {}, lib).packs.length, 'moderation removes an active release');
    accounts.ban(alice.id, false, 'test');
    throws(() => shop.hide(alice.id, ticket), /unavailable/);
    shop.hide(alice.id, newer);
    check(!shop.browse(eve.id, {}, lib).packs.length && owned().length === 1, 'withdrawal does not revoke the purchased snapshot');
    const glb = readFileSync('src/games/blockjam/models/ball.glb').toString('base64');
    const originalModel = readAssetPack({ ...pack, id: 'ball-test', assets: [], models: [{ id: 'ball', name: 'Ball', glb }] });
    throws(() => shop.publish(alice.id, originalModel, { ...offer, cover: 'oops' }, lib), /cover/);
    const model = shop.publish(
      alice.id,
      originalModel,
      { ...offer, price: 0, cover: Buffer.alloc(192 * 192 * 4, 128).toString('base64') },
      lib,
    );
    const thumb = shop.preview(eve.id, model, lib);
    check(thumb.image?.data.startsWith('iVBOR') && !JSON.stringify(thumb).includes(glb), 'encoded cover without original');
    check(!('creditSales' in thumb) && !('cover' in thumb), 'preview only returns permitted fields');
    shop.acquire(eve.id, model, lib);
    check(shop.copy(eve.id, model, lib).pack.models?.[0].glb === glb, 'original binary retained');
    throws(() => shop.report(alice.id, model, lib, 'Mine'), /Unlist/);
    shop.report(eve.id, model, lib, 'Wrong description');
    shop.report(eve.id, model, lib, 'Second click');
    const review = shop.moderation();
    check(
      review.reports.length === 1 &&
        review.reports[0].version === model.version &&
        review.reports[0].reporter === eve.name &&
        review.reports[0].reason === 'Wrong description',
      'report exact version once',
    );
    const update = shop.publish(alice.id, originalModel, { ...offer, price: 0, previous: model.version }, lib);
    check(shop.reportArt(review.reports[0].id)?.image === thumb.image?.data, 'reported cover stays available after an update');
    check(!shop.moderate(model, true) && shop.moderate(update, true), 'only moderate after reviewing the latest listing');
    check(
      shop.moderation().removed[0].listing === model.listing && !shop.browse(bob.id, {}, lib).packs.length,
      'suspended releases hidden',
    );
    throws(() => shop.copy(eve.id, model, lib), /unavailable/);
    throws(() => shop.preview(eve.id, model, lib), /unavailable/);
    throws(() => shop.publish(alice.id, originalModel, { ...offer, price: 0, previous: update.version }, lib), /moderator/);
    check(shop.resolve(review.reports[0].id) && !shop.moderation().reports.length, 'resolved reports removed');
    check(shop.moderate(update, false) && !shop.browse(bob.id, {}, lib).packs.length, 'lifting a suspension never republishes');
    check(shop.copy(eve.id, model, lib).pack.name === originalModel.name, 'acquired copy restored');
    const crossing = assetGuide('crossing').pack;
    const kit = shop.publish(alice.id, { ...crossing, models: originalModel.models }, { ...offer, price: 0 }, lib);
    const entry = shop.browse(eve.id, { search: 'choice', covers: true }, lib).packs[0];
    check(entry.listing === kit.listing && entry.pack.prefabs?.[0].actors === 1 && !!entry.cover, 'search by interaction and see a cover');
    const main = shop.preview(eve.id, kit, lib);
    const post = shop.preview(eve.id, kit, lib, 'iso', 'post');
    check(!!main.image && !!post.image && main.image.data !== post.image.data, 'different previews for each nested definition');
    check(
      !JSON.stringify([entry, main, post]).includes(glb) && !JSON.stringify(main).includes('tide is turning'),
      'no originals or dialogue in public metadata',
    );
    throws(() => shop.preview(eve.id, kit, lib, 'iso', 'missing'), /Unknown prefab/);
    shop.acquire(eve.id, kit, lib);
    check(shop.copy(eve.id, kit, lib).pack.prefabs?.[0].logic?.nodes.length === 7, 'the acquired pack includes logic');
    shop.hide(alice.id, kit);
    throws(() => shop.preview(bob.id, kit, lib, 'iso', 'post'), /unavailable/);
    accounts.delete(alice.id);
    check(!owned()[0].newer, 'unpublished updates have no broken link');
    check(
      owned()[0].creator === 'Former creator' && shop.copy(bob.id, ticket, lib).pack.name === pack.name,
      'buyer keeps the acquired version after account deletion',
    );
    accounts.delete(bob.id);
    accounts.delete(eve.id);
  } finally {
    accounts.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
