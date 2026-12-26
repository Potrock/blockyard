import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Only the optional site build serves the pinned browser modules. Nothing is downloaded here. */
export function phoneSdk(dir: string): Plugin {
  const relay = process.env.PHONE_RELAY ?? 'https://controller.plus';
  if (relay !== 'https://controller.plus' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(relay)) throw Error('Expected the phone service or a loopback test relay.');

  const files = new Map<string, Buffer>();
  const hash = createHash('sha256');
  const modules = readdirSync(join(dir, 'src')).filter(f => f.endsWith('.mjs')).sort();
  for (const file of ['LICENSE.md', ...modules.map(f => 'src/' + f)]) {
    const bytes = readFileSync(join(dir, file));
    hash.update(file + '\0').update(bytes).update('\0');
    files.set('phone/0.40.3/' + file, bytes);
  }
  if (hash.digest('hex') !== '75b38ccc0aedd865c56a7483fe9179c1b9d2909cce878db0f90f4e7035372677')
    throw Error('Expected unmodified phone SDK 0.40.3 sources and license. See docs/PHONE.md.');

  return {
    name: 'phone-sdk',
    config: () => ({ define: { 'import.meta.env.PHONE_RELAY': JSON.stringify(relay) } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = req.url?.split('?')[0].slice(1) ?? '';
        const bytes = files.get(file);
        if (!bytes) return next();
        res.setHeader('Content-Type', file.endsWith('.mjs') ? 'text/javascript' : 'text/plain');
        res.end(bytes);
      });
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        if (!bundle['index.html']) return;
        for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
      },
    },
  };
}
