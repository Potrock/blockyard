import { resolve } from 'node:path';
import { runnerImport, type Plugin, type ResolvedConfig } from 'vite';

const path = 'Blockyard-Creator-Kit.zip';

/** Ship one download with the site. Do not put tutorial data in a game,
 * the play frame, the server or any of the browser's JavaScript chunks. */
export function creatorKit(): Plugin {
  let config: ResolvedConfig;
  let pending: Promise<Uint8Array> | undefined;
  const sources = new Set<string>();
  const build = async () => {
    const entry = resolve(config.root, 'scripts/creator-samples.ts');
    const loaded = await runnerImport<typeof import('./creator-samples.ts')>(entry, {
      resolve: { alias: config.resolve.alias },
    });
    sources.clear();
    sources.add(entry);
    for (const file of loaded.dependencies) sources.add(file);
    return loaded.module.assemble(config.root, (file) => sources.add(file));
  };
  return {
    name: 'blockyard-creator-kit',
    apply: (_, env) => !env.isSsrBuild,
    configResolved(c) { config = c; },
    async buildStart() {
      if (config.command !== 'build') return;
      const source = await build();
      for (const file of sources) this.addWatchFile(file);
      this.emitFile({ type: 'asset', fileName: path, source });
    },
    configureServer(server) {
      server.watcher.on('change', file => { if (sources.has(file)) pending = undefined; });
      server.middlewares.use(async (req, res, next) => {
        if ((req.method !== 'GET' && req.method !== 'HEAD') || req.url?.split('?')[0] !== '/' + path) return next();
        try {
          const file = await (pending ??= build());
          res.writeHead(200, {
            'Content-Type': 'application/zip', 'Content-Length': file.length,
            'Content-Disposition': 'attachment; filename="' + path + '"',
            'Cache-Control': 'no-cache',
          });
          res.end(req.method === 'GET' ? file : undefined);
        } catch (e) {
          pending = undefined;
          next(e);
        }
      });
    },
  };
}
