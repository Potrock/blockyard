#!/usr/bin/env node
// Standalone download. Node 20+ includes all dependencies.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { parseArgs } from 'node:util';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';

const help = `Blockyard asset packs · Node 20+
  node assets.mjs --id my-dock --name "My dock" --out dock.json boat.glb buoy.glb
  node assets.mjs --out mixed.json quay.json boat.glb --animation boat=idle
  node assets.mjs --id sky-mail --out sky-mail.json airmail.source.json
  node assets.mjs dock.json --authorize --upload https://your-host.example/mcp
  node assets.mjs --extend my-dock --revision REV --replace boat=boat-v2.glb --authorize --upload https://your-host.example/mcp

Pass up to 16 assets, including one optional pack JSON and self-contained GLBs
(8 MiB total after compilation). A GLB's filename supplies its model ID. Use
--animation id=clip to select a named loop or --animation id= to stop autoplay.
A JSON pack can contain Model Studio designs, original files and prefabs.
Changing --id updates local part and quest references. Use --replace id=file.glb
to update a GLB and keep its ID, name, hand fit and animation selection.

--id and --name override the JSON pack metadata. Use --out for a new local
file, --upload for your private library, or both. Pass --authorize and open
the printed link on this computer to approve just this pack in a browser.
For unattended use, set BLOCKYARD_EDITOR_TOKEN instead.
Use --extend <id> with the current
--revision <packRevision> to add or change GLBs in a private pack. Without
--extend, --revision replaces the complete pack. This command never publishes.`;

const MiB = 1024 * 1024, limit = 8 * MiB;
function read(path, max) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > max) throw Error(`Expected a file of at most ${max / MiB} MiB at ${path}`);
  return readFileSync(path);
}

// Quick local checks. Studio and the host perform full validation on import.
function inspect(bytes, name) {
  const word = (offset) => bytes.readUInt32LE(offset);
  if (bytes.length < 20 || word(0) !== 0x46546c67 || word(4) !== 2 || word(8) !== bytes.length ||
      word(16) !== 0x4e4f534a || word(12) + 20 > bytes.length)
    throw Error(name + ' needs a complete binary glTF 2.0 file.');
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + word(12)));
  if (doc?.asset?.version !== '2.0') throw Error(name + ' needs glTF asset version 2.0.');
  const stack = [doc];
  while (stack.length) {
    const node = stack.pop();
    for (const [key, value] of Object.entries(node)) {
      if (key === 'uri' && (typeof value !== 'string' || !/^data:[^,]*,/i.test(value)))
        throw Error(name + ' references an external file. Embed all buffers and textures on export.');
      if (value && typeof value === 'object') stack.push(value);
    }
  }
  return (doc.animations ?? []).map((clip, i) => clip.name || 'animation_' + i);
}

function makePack(args, files, library) {
  const json = files.filter((f) => extname(f).toLowerCase() === '.json');
  if (json.length > 1) throw Error('Pass just one pack JSON, followed by any GLB files.');
  if (library && json.length) throw Error('Use either --extend or a pack JSON.');
  const pack = library ?? (json.length ? JSON.parse(read(json[0], 12 * MiB).toString('utf8')) : { version: 1 });
  if (!Array.isArray(pack?.assets ?? []) || !Array.isArray(pack?.models ?? []) || !Array.isArray(pack?.prefabs ?? []) ||
      (json.length && !pack?.assets && !pack?.models && !pack?.prefabs))
    throw Error('Expected a pack JSON with assets, models or prefabs.');
  const count = (pack.assets?.length ?? 0) + (pack.models?.length ?? 0) + files.length - json.length;
  if ((!count && !pack.prefabs?.length) || count > 16) throw Error('Choose 1–16 assets or include a prefab.');
  const original = pack.id;
  pack.id = args.id ?? pack.id;
  pack.name = args.name ?? pack.name ?? pack.id;
  const ids = new Set();
  function register({ id, name }, isPack = false) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(id))
      throw Error('Use --id for the pack. IDs must start with a lowercase letter and contain up to 32 lowercase letters, digits or hyphens.');
    if (typeof name !== 'string' || !name.trim() || name.length > 48 || /[\u0000-\u001f]/.test(name))
      throw Error('Use a single-line name of 1–48 characters for ' + id + '.');
    if (isPack) return;
    if (ids.has(id)) throw Error('Duplicate asset ID ' + id + '. Rename one input.');
    ids.add(id);
  }
  register(pack, true);
  function rename(entry) {
    if (original && original !== pack.id && typeof entry?.asset === 'string' && entry.asset.startsWith(original + '/'))
      entry.asset = pack.id + entry.asset.slice(original.length);
  }
  if ((pack.prefabs?.length ?? 0) > 32) throw Error('Include up to 32 prefab definitions.');
  for (const definition of pack.prefabs ?? []) {
    if (!Array.isArray(definition?.parts) || !definition.parts.length) throw Error('Each prefab needs parts.');
    for (const part of definition.parts) rename(part);
    for (const node of definition.logic?.nodes ?? []) if (node.type === 'carry') rename(node.prop);
  }
  for (const asset of pack.assets ?? []) register(asset);
  const models = pack.models ?? [];
  const clips = new Map();
  const byId = new Map();
  const replacements = new Map();
  for (const pair of args.replace ?? []) {
    const split = pair.indexOf('=');
    const id = pair.slice(0, split), path = pair.slice(split + 1);
    if (split < 1 || extname(path).toLowerCase() !== '.glb') throw Error('Use --replace model-id=file.glb.');
    if (replacements.has(id)) throw Error('Only replace ' + id + ' once.');
    replacements.set(id, path);
  }
  let bytes = 0;
  function include(model, data) {
    bytes += data.length;
    if (bytes > limit) throw Error('GLBs exceed the combined 8 MiB pack limit.');
    clips.set(model.id, inspect(data, model.id));
  }
  for (const model of models) {
    const design = model?.design;
    const id = model?.id ?? design?.id;
    register({ id, name: model?.name ?? design?.name });
    byId.set(id, model);
    if (design !== undefined) {
      if (Object.hasOwn(model, 'glb')) throw Error(id + ' needs just one of design or glb.');
      if (!Array.isArray(design?.parts) || !design.parts.length) throw Error(id + ' needs a design with parts.');
      if (replacements.has(id)) throw Error(id + ' is editable. Change its design in the JSON instead.');
      const names = design.parts.some(p => p.keys?.length) ? ['Loop'] : [];
      for (const clip of design.clips ?? []) if (clip.tracks?.length) names.push(clip.name);
      clips.set(id, names);
      continue;
    }
    if (typeof model.glb !== 'string') throw Error('Expected base64 bytes in ' + model.id + '.');
    if (replacements.has(id)) {
      const data = read(replacements.get(id), limit);
      replacements.delete(id);
      include(model, data);
      model.glb = data.toString('base64');
      continue;
    }
    if (model.glb.startsWith('@')) {
      if (!args.revision || args.out || original !== pack.id || !/^@[a-z][a-z0-9-]{0,31}$/.test(model.glb))
        throw Error('Keep @ references with their original pack and --revision. Use Export source for a portable file.');
      continue;
    }
    const data = Buffer.from(model.glb, 'base64');
    if (data.toString('base64') !== model.glb) throw Error('Invalid base64 in ' + model.id + '.');
    include(model, data);
  }
  if (replacements.size) throw Error('No GLB with ID ' + replacements.keys().next().value + ' in the pack.');
  for (const file of files) {
    if (file === json[0]) continue;
    const ext = extname(file);
    if (ext.toLowerCase() !== '.glb') throw Error('Expected .glb or .json files.');
    const name = basename(file, ext);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) throw Error('Include a letter or digit in the filename for ' + name + '.');
    const id = (/^[a-z]/.test(slug) ? slug : 'model-' + slug).slice(0, 32);
    const data = read(file, limit);
    const model = { id, name, glb: data.toString('base64') };
    register(model);
    include(model, data);
    models.push(model);
    byId.set(id, model);
  }
  if (models.length) pack.models = models;
  for (const pair of args.animation ?? []) {
    const split = pair.indexOf('=');
    const model = byId.get(pair.slice(0, split));
    if (split < 1 || !model) throw Error('Use --animation model-id=clip for an included model.');
    const clip = pair.slice(split + 1);
    if (clip) model.animation = clip;
    else if (model.design) model.animation = null;
    else delete model.animation;
  }
  for (const [id, available] of clips) {
    const model = byId.get(id);
    if (model.animation === null && model.design) continue;
    if (model.animation !== undefined && !available.includes(model.animation))
      throw Error(id + ' has no such animation. Available clips: ' + (available.join(', ') || 'none') + '. Use --animation ' + id + '= to clear it.');
  }
  return { pack, summary: { id: pack.id, assets: [...ids], modelBytes: bytes, prefabs: pack.prefabs?.map(p => p.id) } };
}

function endpointUrl(endpoint) {
  const url = new URL(endpoint);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw Error('Use HTTPS for upload. HTTP is allowed only on localhost.');
  if (url.pathname === '/') url.pathname = '/mcp';
  // The Art setup command includes a tool-menu filter. OAuth uses the
  // canonical resource URL and server-side pack permissions.
  if (url.search === '?focus=art') url.search = '';
  if (!url.pathname.endsWith('/mcp') || url.username || url.password || url.search || url.hash)
    throw Error('Use the server’s /mcp URL without credentials, query parameters or fragments.');
  return url;
}

// A single upload through the site's native OAuth flow. Keep the verifier
// and access token in this process. The browser only gets a local callback.
async function authorize(url, id, revision) {
  if (url.pathname !== '/mcp') throw Error('Use the Blockyard server’s /mcp URL for browser approval.');
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(id) || (revision !== undefined && !/^[0-9a-f]{24}$/.test(revision)))
    throw Error('Check the pack ID and revision before requesting approval.');
  const scope = 'studio.pack:' + id + ':' + (revision ?? 'new');
  const random = () => randomBytes(32).toString('base64url');
  const state = random(), verifier = random();
  const post = async (path, body) => {
    const register = path === 'register';
    const response = await fetch(new URL('/oauth/' + path, url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: register ? { 'Content-Type': 'application/json' } : {},
      body: register ? JSON.stringify(body) : new URLSearchParams(body),
    });
    if (!response.ok) throw Error('Pack approval failed at ' + path + ' (HTTP ' + response.status + ').');
    return response.json();
  };
  const listener = createServer();
  let timer;
  try {
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const host = '127.0.0.1:' + listener.address().port;
    const redirect_uri = 'http://' + host + '/approved';
    const { client_id } = await post('register', {
      client_name: 'Blockyard asset helper', redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none',
    });
    if (typeof client_id !== 'string' || !client_id) throw Error('Invalid registration response.');
    const consent = new URL('/oauth/authorize', url);
    consent.search = new URLSearchParams({
      client_id, response_type: 'code', redirect_uri, scope, state, resource: url.href,
      code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    const code = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Approval timed out. Run the command again.')), 300000);
      listener.on('request', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        if (req.headers.host !== host || req.method !== 'GET' || !req.url.startsWith('/approved?'))
          return res.writeHead(404).end();
        const q = new URLSearchParams(req.url.slice('/approved?'.length));
        if (q.get('state') !== state || q.getAll('state').length !== 1) return res.writeHead(400).end();
        if (q.has('error') || q.getAll('code').length !== 1 || !q.get('code')) {
          res.end('Upload cancelled. You may close this tab.');
          return reject(Error('Upload cancelled.'));
        }
        res.end('Approval received. Return to the terminal to check the upload.');
        resolve(q.get('code'));
      });
      console.error('Open this link on the same computer to approve the private pack ' + id + '.\n' + consent.href);
    });
    const grant = await post('token', {
      grant_type: 'authorization_code', client_id, code, code_verifier: verifier, redirect_uri, resource: url.href,
    });
    if (grant.scope !== scope || typeof grant.access_token !== 'string' || !grant.access_token || grant.refresh_token)
      throw Error('The server did not return the requested single-pack grant.');
    return {
      token: grant.access_token,
      close: () => post('revoke', { client_id, token: grant.access_token }),
    };
  } finally {
    clearTimeout(timer);
    listener.close();
    listener.closeAllConnections();
  }
}

let approval;
// The stateless endpoint accepts individual authenticated MCP calls.
async function call(endpoint, name, args) {
  const url = endpointUrl(endpoint);
  const token = approval?.token ?? process.env.BLOCKYARD_EDITOR_TOKEN;
  if (!token) throw Error('Use --authorize for browser approval or set BLOCKYARD_EDITOR_TOKEN in the environment.');
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
    },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  if (!response.ok) throw Error(name + ' failed (HTTP ' + response.status + '). Check the MCP endpoint and editor access.');
  const { result, error } = await response.json();
  const data = result?.structuredContent;
  if (error || result?.isError) throw Error(data?.error || error?.message || 'The server rejected the pack.');
  return data;
}

async function extend(args) {
  if (args.extend === undefined) return;
  const data = await call(args.upload, 'read_asset_pack', { id: args.extend, source: true });
  if (data?.pack?.id !== args.extend || data.packRevision !== args.revision)
    throw Error('Pack changed. Check list_asset_packs and review the current version before retrying.');
  return data.pack;
}

async function upload(endpoint, pack, packRevision) {
  const data = await call(endpoint, 'upload_asset_pack', { pack, packRevision });
  if (data?.id !== pack.id || typeof data.packRevision !== 'string') throw Error('Unexpected upload result. Check list_asset_packs before retrying.');
  return data.packRevision;
}

function safe(text) {
  for (const token of [process.env.BLOCKYARD_EDITOR_TOKEN, approval?.token])
    if (token) text = text.replaceAll(token, '[redacted]');
  return text;
}

try {
  const string = { type: 'string' };
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      id: string, name: string, out: string, upload: string, revision: string, extend: string,
      authorize: { type: 'boolean' },
      replace: { type: 'string', multiple: true },
      animation: { type: 'string', multiple: true }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || !process.argv[2]) {
    console.log(help);
  } else {
    if (!values.out && !values.upload) throw Error('Choose --out file.json or --upload <MCP URL>. See --help.');
    if (values.revision !== undefined && !values.upload) throw Error('--revision only applies to uploads.');
    if (values.authorize && !values.upload) throw Error('Use --authorize together with --upload.');
    if (values.extend !== undefined) {
      if (!values.upload || !values.revision || values.out || values.id !== undefined || !values.extend)
        throw Error('Use --extend pack-id with --upload and --revision, without --out or --id.');
      if (positionals.some(path => extname(path).toLowerCase() !== '.glb'))
        throw Error('Only pass GLBs alongside --extend.');
      if (!positionals.length && !values.replace && !values.animation && !values.name)
        throw Error('Supply a new GLB, --replace, --animation or --name to change this pack.');
      if (values.authorize) approval = await authorize(endpointUrl(values.upload), values.extend, values.revision);
    }
    const { pack, summary } = makePack(values, positionals, await extend(values));
    if (values.out) {
      writeFileSync(values.out, JSON.stringify(pack, null, 2) + '\n', { flag: 'wx' });
      summary.out = values.out;
    }
    if (values.upload) {
      if (values.authorize && !approval)
        approval = await authorize(endpointUrl(values.upload), pack.id, values.revision);
      summary.packRevision = await upload(values.upload, pack, values.revision);
    }
    console.log(safe(JSON.stringify(summary)));
  }
} catch (error) {
  console.error('assets.mjs: ' + safe(error.message).replace(/[\u0000-\u001f]/g, ' ').slice(0, 400));
  process.exitCode = 1;
} finally {
  if (approval && process.exitCode === 1)
    await approval.close().catch(() => console.error('Could not disconnect. This approval expires after five minutes.'));
}
