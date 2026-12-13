import { MicroModel, type MicroSnapshot } from '../art/micro/model';
import type { MeshData } from '../api/client';
import url from '../workers/sculpt.worker?worker&url';
import { startWorker } from './storage';

interface Request {
  model: MicroSnapshot;
  signal?: AbortSignal;
  done(mesh: MeshData | null): void;
  fail(error: Error): void;
}

// One worker per tab, shared between the stage and the game. Skip work for a closed
// preview. A mobile device never has to hold all intermediate voxel grids at once.
const pending: Request[] = [];
let busy = false,
  worker: Worker | undefined,
  serial = typeof Worker === 'undefined';
let retire: ReturnType<typeof setTimeout> | undefined;

export async function sculpt(model: MicroModel, signal?: AbortSignal) {
  if (signal?.aborted) return null;
  const snapshot = model.snapshot();
  if (!snapshot.boxes.length) throw Error('Empty microvoxel model');
  return new Promise<MeshData | null>((done, fail) => {
    pending.push({ model: snapshot, signal, done, fail });
    next();
  });
}

function stop() {
  worker?.terminate();
  worker = undefined;
}

function next() {
  if (busy) return;
  clearTimeout(retire);
  let task = pending.shift();
  while (task?.signal?.aborted) {
    task.done(null);
    task = pending.shift();
  }
  if (!task) {
    if (worker) retire = setTimeout(stop, 20000);
    return;
  }
  busy = true;
  const job = task;
  let timeout: ReturnType<typeof setTimeout>;
  const finish = ({ mesh, error }: { mesh?: MeshData; error?: string }) => {
    clearTimeout(timeout);
    if (worker) worker.onmessage = worker.onerror = worker.onmessageerror = null;
    if (job.signal?.aborted) job.done(null);
    else if (error || !mesh) job.fail(Error(error || 'Could not compile sculpture'));
    else job.done(mesh);
    busy = false;
    next();
  };
  const fallback = () => {
    clearTimeout(timeout);
    stop();
    serial = true;
    // No module workers. Yield between builds even if several designs are ready.
    setTimeout(() => {
      try {
        finish(job.signal?.aborted ? {} : { mesh: MicroModel.restore(job.model).mesh() });
      } catch (e) {
        finish({ error: e instanceof Error ? e.message : 'Invalid sculpture' });
      }
    }, 0);
  };
  if (serial) return fallback();
  try {
    const w = (worker ??= startWorker(url, { name: 'blockyard-sculpt' }));
    w.onmessage = (e) => finish(e.data);
    w.onerror = w.onmessageerror = () => {
      if (worker === w) fallback();
    };
    timeout = setTimeout(() => {
      stop();
      finish({ error: 'Sculpture took too long to build' });
    }, 15000);
    // Retain a small copy of the inputs in case worker startup fails. The much
    // larger triangle and texture buffers move back from the worker by transfer.
    w.postMessage(job.model);
  } catch {
    fallback();
  }
}
