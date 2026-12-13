/// <reference lib="webworker" />
import { bakeCharacter, characterBuffers, type BakedCharacter } from '../character/build';
import { characterLook, characterUrl } from '../character/look';

declare const self: DedicatedWorkerGlobalScope;

// The production worker's content hash covers the builder, palette and rig. Cache just
// anonymous model data, never account identifiers, custom URLs, private drafts or code.
const STORE = 'models';
const LIMIT = 28;
let cache: IDBDatabase | undefined;
const opening = new Promise<void>(resolve => {
  if (!import.meta.env.PROD || self.origin === 'null') return resolve();
  try {
    const open = indexedDB.open('blockyard.characters', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE).createIndex('created', 'created');
    open.onerror = open.onblocked = () => resolve();
    open.onsuccess = () => {
      const db = cache = open.result;
      db.onversionchange = () => { db.close(); cache = undefined; };
      db.onclose = () => { cache = undefined; };
      resolve();
    };
    // Avoid a blocked storage prompt or another tab delaying the first job.
    setTimeout(resolve, 20);
  } catch { resolve(); }
});

function read(key: string): Promise<BakedCharacter | undefined> {
  return new Promise(resolve => {
    if (!cache) return resolve(undefined);
    try {
      const request = cache.transaction(STORE).objectStore(STORE).get(key);
      // A busy database must never block entering a room.
      const giveUp = setTimeout(resolve, 25);
      request.onsuccess = () => {
        clearTimeout(giveUp);
        const m = request.result?.mesh;
        resolve(m?.swatch instanceof Map && m.distant && m.atlas?.albedo instanceof Uint8Array ? m : undefined);
      };
      request.onerror = () => { clearTimeout(giveUp); resolve(undefined); };
    } catch { resolve(undefined); }
  });
}

function remember(key: string, mesh: BakedCharacter) {
  if (!cache) return;
  try {
    const store = cache.transaction(STORE, 'readwrite').objectStore(STORE);
    // put clones synchronously, before the vertex buffers are transferred.
    store.put({ mesh, created: Date.now() }, key);
    const count = store.count();
    count.onsuccess = () => {
      let remove = count.result - LIMIT;
      if (remove <= 0) return;
      const keys = store.index('created').openKeyCursor();
      keys.onsuccess = () => {
        const c = keys.result;
        if (!c) return;
        store.delete(c.primaryKey);
        if (--remove > 0) c.continue();
      };
    };
  } catch { /* Full or disabled storage. */ }
}

self.onmessage = async (e: MessageEvent<string>) => {
  try {
    const look = characterLook(e.data);
    if (!look) return self.postMessage(null);
    await opening;
    const key = self.location.pathname + ':' + characterUrl(look);
    const old = await read(key);
    const mesh = old ?? bakeCharacter(look);
    const buffers = characterBuffers(mesh);
    if (!old && buffers.reduce((n, b) => n + b.byteLength, 0) <= 1.5 * 1024 * 1024) remember(key, mesh);
    self.postMessage(mesh, buffers);
  } catch {
    // Bad or stale data can be rebuilt on the requesting page.
    self.postMessage(null);
  }
};
