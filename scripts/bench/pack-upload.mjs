import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { unzipSync } from 'fflate';

// Use the downloadable script on the test site's own kit, with no editor
// token, user CLI configuration or public service involved.
export async function verifyPackUpload({ page, origin, site, editor, endpoint }) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  assert.equal(new URL(site).hostname, '127.0.0.1');
  assert.equal(new URL(endpoint).origin, origin);
  const { creatorKit, uploadHelper } = await editor.call('asset_pack_guide');
  assert.equal(creatorKit, site + '/Blockyard-Creator-Kit.zip');
  const archive = await fetch(creatorKit, { redirect: 'error' });
  assert(archive.ok);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  assert.equal(uploadHelper.entry, 'Creator-Kit/scripts/assets.mjs');
  assert.equal(createHash('sha256').update(files[uploadHelper.entry]).digest('hex'), uploadHelper.sha256);
  const root = await mkdtemp(join(tmpdir(), 'blockyard-pack-'));
  const id = 'sky-mail';
  async function run(button, args, failure) {
    const popup = await page.context().newPage();
    const proc = spawn(process.execPath, ['assets.mjs', '--authorize', '--upload', endpoint, ...args], {
      cwd: root, env: {}, stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000,
    });
    const exit = once(proc, 'close');
    let output = '', log = '';
    proc.stdout.on('data', b => output += b);
    proc.stderr.on('data', b => log += b);
    const lines = createInterface({ input: proc.stderr });
    try {
      let link;
      for await (const line of lines) {
        if (line.startsWith(origin + '/oauth/authorize?')) {
          link = new URL(line);
          break;
        }
      }
      assert(link, 'Helper must request browser approval at the test server');
      const redirect = new URL(link.searchParams.get('redirect_uri'));
      assert.equal(redirect.protocol, 'http:');
      assert.equal(redirect.hostname, '127.0.0.1');
      assert.equal(redirect.pathname, '/approved');
      assert(redirect.port);
      // Permit only this command's temporary callback in the disposable tab.
      await popup.route(redirect.href + '?*', r => r.continue());
      await popup.goto(link.href);
      assert((await popup.locator('h1').innerText()).includes(id));
      await popup.getByRole('button', { name: button, exact: true }).click({ timeout: 5000 });
      await popup.waitForURL(redirect.href + '?*', { timeout: 5000 });
      const [status] = await exit;
      assert(!/by[rae]_[\w-]{43}/.test(output + log), 'No bearer tokens in helper output');
      if (failure) {
        assert.equal(status, 1);
        assert(log.includes(failure), failure);
        assert.equal(output, '');
        return;
      }
      assert.equal(status, 0);
      assert(output.length < 1024);
      return JSON.parse(output);
    } finally {
      lines.close();
      if (proc.exitCode === null && !proc.signalCode) proc.kill();
      await exit;
      await popup.close();
    }
  }
  try {
    for (const path of ['scripts/assets.mjs', 'Orrery.glb', 'airmail.source.json'])
      await writeFile(join(root, path.split('/').at(-1)), files['Creator-Kit/' + path]);
    const create = ['airmail.source.json', '--id', id];
    await run('Cancel', create, 'Upload cancelled');
    assert.equal((await editor.call('list_asset_packs')).packs.length, 0);
    const first = await run('Create pack', create);
    const extend = ['--extend', id, '--revision', first.packRevision];
    await run('Update pack', [...extend, '--replace', 'unknown=Orrery.glb'], 'No GLB with ID');
    const added = await run('Update pack', [...extend, 'Orrery.glb', '--animation', 'orrery=Orbit']);
    assert.notEqual(first.packRevision, added.packRevision);
    const result = await editor.call('read_asset_pack', { id, source: true });
    assert.equal(result.packRevision, added.packRevision);
    assert.equal(result.pack.models[0].design.id, 'clover');
    assert.equal(result.pack.models.at(-1).glb, '@orrery');
    assert.equal(result.pack.models.at(-1).animation, 'Orbit');
    assert(JSON.stringify(result.pack.prefabs).includes('sky-mail/letter'));
    const view = await editor.call('preview_asset_pack', { id, reference: 'orrery' });
    assert.equal(view.image.mimeType, 'image/png');
    assert(view.metres.every(n => n > 0));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
