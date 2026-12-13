import { restoreCharacter, type BakedCharacter, type CharacterMesh } from '../character/build';
import workerUrl from '../workers/character.worker?worker&url';
import { startWorker } from './storage';
import { characterModel, characterScene } from './character';

type Job = {
  url: string;
  current(): boolean;
} & (
  | { portrait: true; ready(body: CharacterMesh | null): void }
  | { portrait?: false; ready(model: ReturnType<typeof characterModel>): void }
);

// Shared by consecutive rooms. A just-closed library can leave at most one job
// per worker running. Its queued appearances and scene objects are skipped.
const jobs: Job[] = [];
const idle: Worker[] = [];
let busy = 0;
let retire: ReturnType<typeof setTimeout> | undefined;
let mainOnly = typeof Worker === 'undefined';
const limit = typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency >= 8 ? 3 : navigator.hardwareConcurrency >= 5 ? 2 : 1;

/** Overlap the first avatar worker's script and local cache startup with
 * building terrain. No appearances are requested until a model is in view. */
export function prepareCharacterWorker() {
  if (mainOnly || busy || idle.length) return;
  try {
    const worker = startWorker(workerUrl, { name: 'blockyard-character' });
    worker.onerror = () => {
      const index = idle.indexOf(worker);
      if (index >= 0) idle.splice(index, 1);
      worker.terminate();
    };
    idle.push(worker);
    dispatch(); // Retire this worker too if the room never needs it.
  } catch { /* The normal demand path has its own fallback. */ }
}

export function queueCharacter(job: Job) {
  jobs.push(job);
  dispatch();
}

function dispatch() {
  clearTimeout(retire);
  while (busy < (mainOnly ? 1 : limit) && jobs.length) {
    const job = jobs.shift()!;
    if (!job.current()) continue;
    busy++;
    build(job);
  }
  if (!busy && idle.length) retire = setTimeout(() => {
    for (const worker of idle.splice(0)) worker.terminate();
  }, 20_000);
}

function build(job: Job) {
  const done = (data: BakedCharacter | null) => {
    if (job.current()) {
      try {
        if (job.portrait) job.ready(data ? restoreCharacter(data) : null);
        else job.ready(data ? characterScene(restoreCharacter(data)).gltf : characterModel(job.url));
      } catch {
        job.ready(null);
      }
    }
    busy--;
    dispatch();
  };
  // No workers (including headless tests): still yield between figures.
  if (mainOnly) return void setTimeout(() => done(null), 0);
  let worker: Worker | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  let settled = false;
  const fail = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timeout);
    worker?.terminate();
    mainOnly = true;
    setTimeout(() => done(null), 0);
  };
  try {
    const w = worker = idle.pop() ?? startWorker(workerUrl, { name: 'blockyard-character' });
    w.onmessage = (event: MessageEvent<BakedCharacter | null>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      w.onmessage = w.onerror = w.onmessageerror = null;
      idle.push(w);
      done(event.data);
    };
    w.onerror = w.onmessageerror = fail;
    timeout = setTimeout(fail, 8000);
    w.postMessage(job.url);
  } catch { fail(); }
}
