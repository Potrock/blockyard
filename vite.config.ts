import { defineConfig, type Plugin } from 'vite';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip, gzipSync } from 'node:zlib';
import { phoneSdk } from './scripts/phone.ts';
import { bakedMaps } from './scripts/baked-maps.ts';
import { creatorKit } from './scripts/creator-kit.ts';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Compress the exact production bytes after sourcemap links are written.
 * Keep both encodings outside the directory a frame can request by URL. */
function frameCompression(): Plugin {
  const brotli = promisify(brotliCompress);
  const gzipped = promisify(gzip);
  return {
    name: 'blockyard-frame-compression',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) return;
      const encoded = join(dir, 'encoded');
      await mkdir(encoded, { recursive: true });
      await Promise.all(Object.keys(bundle).map(async path => {
        if (!/^assets\/[\w-][\w.-]*\.(js|css|wasm)$/.test(path)) return;
        const body = await readFile(join(dir, path));
        const file = join(encoded, basename(path));
        await Promise.all([
          brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).then(bytes => writeFile(file + '.br', bytes)),
          gzipped(body, { level: 9 }).then(bytes => writeFile(file + '.gzip', bytes)),
        ]);
      }));
    },
  };
}

/**
 * The files the games' server code names by URL (`import rifle from './rifle.glb?url'`: models,
 * pictures), in the games a production server runs: following the production room registry's
 * imports within `src/games`. Development games live in a different registry.
 * The server sends those URLs to players' screens as the build names them (`/assets/rifle-<hash>.glb`).
 */
function serverAssets(root = r('.')): string[] {
  const games = join(root, 'src/games');
  const asFile = (p: string) => ['', '.ts', '/index.ts'].map((e) => p + e).find((f) => existsSync(f) && statSync(f).isFile());
  const seen = new Set<string>();
  const assets = new Set<string>();
  const queue = [join(games, 'rooms.ts')];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of code.matchAll(/\b(?:import|export)\s*(?:\(\s*)?(type\s+)?(?:[\w$*{}\s,]*?\bfrom\s*)?['"](\.[^'"\n]*)['"]/g)) {
      if (m[1]) continue;
      const path = resolve(dirname(file), m[2].replace(/\?.*$/, ''));
      if (!path.startsWith(games + sep)) continue;
      if (m[2].endsWith('?url')) assets.add(path);
      else {
        const next = asFile(path);
        if (next) queue.push(next);
      }
    }
  }
  return [...assets];
}

/**
 * The site has every file the games' server code names by URL, although that code isn't in the
 * browser's build (see `serverAssets`): a client build emits each, as the server's build names it
 * (the same name and contents give the same hashed file name). In development Vite serves them
 * from the source folders.
 */
function withServerAssets(): Plugin {
  return {
    name: 'server-assets',
    apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
    buildStart() {
      for (const file of serverAssets()) this.emitFile({ type: 'asset', name: basename(file), originalFileName: relative(r('.'), file), source: readFileSync(file) });
    },
  };
}

/** Derive card art from just the covers present in this browser build. Keep the
 * originals for the featured game. Both URLs include the hash of their own
 * contents, so a card can change independently of its large cover. */
function gameCards(): Plugin {
  return {
    name: 'blockyard-game-cards',
    apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') return;
        const covers = Object.values(bundle).filter(f => f.type === 'asset' && /^assets\/cover-[\w-]+\.webp$/.test(f.fileName));
        const { default: sharp } = await import('sharp');
        const tags = await Promise.all(covers.map(async cover => {
          if (cover.type !== 'asset') return '';
          const source = await sharp(cover.source).resize({ width: 512, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
          const card = this.emitFile({ type: 'asset', name: 'card.webp', source });
          return `<meta name="blockyard-card" data-cover="/${cover.fileName}" content="/${this.getFileName(card)}">`;
        }));
        page.source = String(page.source).replace('</head>', tags.join('\n    ') + '\n  </head>');
      },
    },
  };
}

/** Only offer modulepreloads for hashed, local, built-in clients. No game code
 * runs on a hover, and a community listing can never supply a preload URL. */
function gameHints(): Plugin {
  let defaultHost = '';
  return {
    name: 'blockyard-game-hints',
    apply: 'build',
    configResolved(config) {
      const server = config.env.VITE_GAME_SERVER;
      if (server && /^wss?:\/\/[a-z0-9.:\[\]-]+\/*$/i.test(server)) defaultHost = server;
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        // Static hosts don't all compress application/wasm. Keep a raw fallback
        // and use a binary extension so the host won't decode this file twice.
        if (!bundle['index.html']) return;
        const wasm = Object.values(bundle).find(f => /\/voxel_engine_bg-[\w-]+\.wasm$/.test(f.fileName));
        if (wasm?.type === 'asset') this.emitFile({
          type: 'asset', fileName: wasm.fileName + '.bin', source: gzipSync(wasm.source, { level: 9 }),
        });
      },
    },
    transformIndexHtml(html, { path, bundle }) {
      if (!bundle) return;
      const files = Object.values(bundle);
      const wasm = files.find(f => /\/voxel_engine_bg-[\w-]+\.wasm$/.test(f.fileName));
      if (path === '/frame.html') return wasm ? [
        { tag: 'link', attrs: { rel: 'preload', as: 'fetch', crossorigin: '', href: '/' + wasm.fileName }, injectTo: 'head-prepend' },
      ] : [];
      const tags = [];
      if (defaultHost) tags.push(`<meta name="blockyard-host" content="${defaultHost}">`);
      const welcome = files.find((f) => f.type === 'chunk' && f.isEntry && f.name === 'welcome');
      if (welcome)
        html = html.replace('<!-- public room -->', `<script type="module" async crossorigin src="/${welcome.fileName}"></script>`);
      if (wasm) tags.push(`<meta name="blockyard-engine" content="/${wasm.fileName}">`);
      // Vite emits unconditional hints for the main module's static imports.
      // Supply the remaining graph for a selected built-in only.
      const importsOf = (file: string) => {
        const seen = new Set([file]);
        for (const path of seen) {
          const chunk = bundle[path];
          if (chunk?.type === 'chunk') for (const dep of chunk.imports) seen.add(dep);
        }
        return seen;
      };
      const main = files.find(f => f.type === 'chunk' && f.isEntry && f.name === 'main');
      const runtime = files.find(f => f.type === 'chunk' && Object.hasOwn(f.modules, r('./src/platform/runtime.ts')));
      const shared = main ? importsOf(main.fileName) : new Set<string>();
      const hints = (file: string) => [...importsOf(file)].filter(path =>
        !shared.has(path) && /^assets\/[\w-][\w.-]*\.js$/.test(path)).map(path => '/' + path);
      if (runtime) {
        const renderer = hints(runtime.fileName);
        tags.push(`<meta name="blockyard-renderer" content="${renderer.join(' ')}">`);
        for (const path of renderer) shared.add(path.slice(1));
      }
      for (const file of files) {
        if (file.type !== 'chunk' || !file.isDynamicEntry) continue;
        const id = file.facadeModuleId?.match(/\/src\/games\/([a-z0-9-]+)\/client\.ts$/)?.[1];
        if (id && /^assets\/[\w-]+\.js$/.test(file.fileName)) {
          const deps = hints(file.fileName).filter(path => path !== '/' + file.fileName);
          tags.push(`<meta name="blockyard-client" data-game="${id}" content="/${file.fileName}" data-deps="${deps.join(' ')}">`);
        }
      }
      // Keep the charset declaration in the document's first 1024 bytes.
      return html.replace('<!-- built-in clients -->', tags.join('\n    '));
    },
  };
}

/** Each output chunk's modules (the page's and its workers'), for `scripts/check-bundle.mjs`. */
const chunks: { file: string; worker: boolean; entry: boolean; imports: string[]; modules: { id: string; length: number }[] }[] = [];

/**
 * With `BUNDLE_REPORT` set, a client build writes which modules each of its chunks carries (and
 * how much of each is left after tree-shaking) to `<outDir>/.bundle-report.json`: the bundle
 * check reads it (and deletes it). `worker`: the plugin as the workers' builds run it.
 */
function bundleReport(worker: boolean): Plugin | null {
  if (!process.env.BUNDLE_REPORT) return null;
  return {
    name: 'bundle-report',
    apply: (_, env) => !env.isSsrBuild,
    buildStart() {
      if (!worker) chunks.length = 0;
    },
    generateBundle(_, bundle) {
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk') continue;
        const modules = Object.entries(out.modules).map(([id, m]) => ({ id, length: m.renderedLength }));
        chunks.push({ file: out.fileName, worker, entry: out.isEntry, imports: out.imports, modules });
      }
    },
    writeBundle(options) {
      if (worker) return;
      writeFileSync(join(options.dir ?? 'dist', '.bundle-report.json'), JSON.stringify({ chunks }, null, 1));
    },
  };
}

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@platform\/art$/, replacement: r('./src/platform/art/index.ts') },
      { find: /^@platform\/kits$/, replacement: r('./src/platform/kits/index.ts') },
      { find: /^@platform\/items$/, replacement: r('./src/platform/items/index.ts') },
      { find: /^@platform\/client\/kits$/, replacement: r('./src/platform/client-kits/index.ts') },
      { find: /^@platform\/client\/math$/, replacement: r('./src/platform/api/client/math.ts') },
      { find: /^@platform\/client$/, replacement: r('./src/platform/api/client.ts') },
      { find: /^@platform$/, replacement: r('./src/platform/index.ts') },
      { find: /^@engine\//, replacement: r('./engine/pkg/') },
    ],
  },
  // (The frame alone needs neither the site's files nor the built-in games' server-named ones.)
  plugins: process.env.FRAME_ONLY ? [gameHints(), frameCompression()] : [
    process.env.PHONE_SDK ? phoneSdk(process.env.PHONE_SDK) : null,
    gameHints(), gameCards(), creatorKit(), bakedMaps(), withServerAssets(), bundleReport(false),
  ],
  publicDir: process.env.FRAME_ONLY ? false : 'public',
  // (A sandboxed frame is an opaque origin: its requests for the page's modules come from `null`.)
  server: { port: 5173, strictPort: false, cors: { origin: [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, 'null'] } },
  worker: { format: 'es', plugins: () => [bundleReport(true)] },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
    // The site's page, and the page an uploaded game's sandboxed frame shows (src/frame.ts). With
    // FRAME_ONLY, the frame alone (`npm run build:frame`: the game server serves it, host/frame.ts).
    rollupOptions: {
      // The hub and uploaded games both use the public API. Keep the tiny
      // part used by catalog entries out of the full @platform namespace.
      treeshake: { moduleSideEffects: (id) => !/\/src\/platform\/(?:(?:client-kits|art)\/)?index\.ts$/.test(id) },
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'catalog',
              test: /\/src\/platform\/(?:api\/(?:definitions|sailing|pixel-model)|character\/prop|art\/pixels)\.ts$/,
              includeDependenciesRecursively: false,
            },
            {
              // The shared sports camera, court paint and announcer are
              // independent of the world generator and island scenery.
              name: 'sports',
              test: /\/src\/platform\/(?:art\/(?:arena|marquee)|client-kits\/(?:courtside|sideline|hud\/announcer))\.ts$/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'player',
              test: /\/src\/platform\/client-kits\/(?:(?:firstperson|figures|sounds)\/|hud\/dom\.ts)/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'scenery',
              test: /\/src\/platform\/(?:art\/micro\/(?!model\.ts)|client-kits\/sculptures\.ts)/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'voyage',
              test: /\/src\/platform\/(?:art\/coast\/|client-kits\/voyage\/)/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'surfaces',
              test: /\/src\/platform\/(?:art\/direction|api\/(?:math|materials|landmarks))\.ts$/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
      input: process.env.FRAME_ONLY
        ? { frame: r('./frame.html') }
        : { main: r('./index.html'), frame: r('./frame.html'), welcome: r('./src/welcome.ts') },
    },
  },
});
