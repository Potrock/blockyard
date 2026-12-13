import { restore, starter, type Project } from './project';

const key = 'blockyard.studio.v1';
const marker = '{"indexedDB":1}';
const stores = ['library', 'models'];
export interface DraftLibrary { projects: Project[]; index: number }
export type SaveState = 'saved' | 'saving' | 'failed' | 'unreadable';

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(key, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(Error('Draft database unavailable.'));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

function complete(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

function modelSize(library: DraftLibrary) {
  let total = 0;
  for (const p of library.projects) total += p.cover?.length ?? 0;
  for (const p of library.projects) for (const pack of p.packs ?? [])
    for (const file of pack.models ?? []) total += file.glb.length;
  return total;
}

/** One local Studio session. Small libraries keep the synchronous v1 format. A library
 * with large imports moves atomically to IndexedDB, storing model data separately so
 * typing and dragging only write project metadata. Live projects never use this store. */
export class LocalDrafts {
  newLibrary = false;
  private indexed = false;
  private unreadable = false;
  private files = new Map<string, string>();
  private db?: IDBDatabase;
  private busy = false;
  private changed = false;

  private async connect() {
    if (this.db) return this.db;
    const db = await database();
    db.onversionchange = db.onclose = () => {
      db.close();
      this.db = undefined;
    };
    return this.db = db;
  }

  private recover(): DraftLibrary {
    // Never autosave an empty starter over an existing library that failed to open.
    this.unreadable = true;
    return { projects: [starter()], index: 0 };
  }

  private restore(data: DraftLibrary) {
    const all = data.projects.map(restore);
    const projects = all.filter((p): p is Project => p !== null);
    if (!projects.length) return this.recover();
    this.unreadable = all.length !== projects.length;
    return { projects, index: projects[data.index] ? data.index : 0 };
  }

  load(): DraftLibrary | Promise<DraftLibrary> {
    try {
      const value = localStorage.getItem(key);
      if (value === null) {
        this.newLibrary = true;
        return { projects: [starter()], index: 0 };
      }
      if (value !== marker) return this.restore(JSON.parse(value));
      this.indexed = true;
      return this.read().catch(() => this.recover());
    } catch {
      return this.recover();
    }
  }

  private async read() {
    const tx = (await this.connect()).transaction(stores);
    const manifest = tx.objectStore('library').get('current');
    const files = tx.objectStore('models').getAll();
    await complete(tx);
    const library: DraftLibrary = manifest.result;
    for (const { path, glb } of files.result) this.files.set(path, glb);
    for (const p of library.projects) if (p.cover) p.cover = this.files.get(p.cover) ?? p.cover;
    for (const p of library.projects) for (const pack of p.packs ?? [])
      for (const model of pack.models ?? []) model.glb = this.files.get(model.glb) ?? '';
    return this.restore(library);
  }

  save(library: DraftLibrary, status: (state: SaveState) => void) {
    if (this.unreadable) return status('unreadable');
    if (this.busy) {
      this.changed = true;
      return;
    }
    if (!this.indexed && modelSize(library) <= 256 * 1024) {
      try {
        localStorage.setItem(key, JSON.stringify(library));
        return status('saved');
      } catch { /* Other drafts or source files can also exceed the browser's quota. */ }
    }
    this.busy = true;
    status('saving');
    void this.flush(library, status);
  }

  private async flush(library: DraftLibrary, status: (state: SaveState) => void) {
    try {
      const db = await this.connect();
      do {
        // Coalesce edits made while the previous transaction was writing.
        this.changed = false;
        const files = new Map<string, string>();
        const cover = (index: number, jpeg: string) => {
          const path = index + '/cover';
          files.set(path,jpeg);
          return path;
        };
        const projects = library.projects.map((project, index) => ({
          ...project,
          ...(project.cover && {cover:cover(index,project.cover)}),
          packs: project.packs?.map((pack) => ({
            ...pack,
            models: pack.models?.map((model) => {
              const path = index + '/' + pack.id + '/' + model.id;
              files.set(path, model.glb);
              return { ...model, glb: path };
            }),
          })),
        }));
        const tx = db.transaction(stores, 'readwrite');
        const models = tx.objectStore('models');
        try {
          if (!this.indexed) models.clear();
          for (const [path, glb] of files) if (glb !== this.files.get(path)) models.put({ path, glb }, path);
          for (const path of this.files.keys()) if (!files.has(path)) models.delete(path);
          tx.objectStore('library').put({ projects, index: library.index }, 'current');
        } catch (error) {
          tx.abort();
          throw error;
        }
        await complete(tx);
        // The original copy remains authoritative until the complete replacement is durable.
        if (!this.indexed) localStorage.setItem(key, marker);
        this.indexed = true;
        this.files = files;
      } while (this.changed);
      status('saved');
    } catch {
      // Some private windows disable IndexedDB but allow a smaller local copy.
      if (!this.indexed && modelSize(library) < 5 * 1024 * 1024) {
        try {
          localStorage.setItem(key, JSON.stringify(library));
          return status('saved');
        } catch { /* Keep the last successful draft. */ }
      }
      status('failed');
    } finally {
      this.busy = false;
    }
  }
}
