import { startWorker } from '../client/storage';
import url from '../workers/ground.worker?worker&url';
import { groundGeometry, type GroundInput, type GroundOutput } from './ground-geometry';

interface Job {
  input: GroundInput;
  cancelled: () => boolean;
  install: (output: GroundOutput) => void;
}
const waiting: Job[] = [];
let worker: Worker | undefined;
let running = false,
  fallback = false;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Large dioramas share one short-lived worker. A slider may produce many
 * revisions before the first finishes. Only retain jobs for live canvases. */
export function compileGround(input: GroundInput, cancelled: Job['cancelled'], install: Job['install']) {
  for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].cancelled()) waiting.splice(i, 1);
  waiting.push({ input, cancelled, install });
  next();
}

function close() {
  worker?.terminate();
  worker = undefined;
}
function next() {
  if (running) return;
  clearTimeout(idle);
  while (waiting[0]?.cancelled()) waiting.shift();
  const job = waiting.shift();
  if (!job) {
    if (worker) idle = setTimeout(close, 15000);
    return;
  }
  running = true;
  let timer: ReturnType<typeof setTimeout>;
  const finish = (result?: GroundOutput) => {
    clearTimeout(timer);
    if (worker) worker.onmessage = worker.onmessageerror = worker.onerror = null;
    try {
      if (!job.cancelled()) job.install(result ?? groundGeometry(job.input));
    } finally {
      running = false;
      next();
    }
  };
  const fail = () => {
    fallback = true;
    close();
    finish();
  };
  if (fallback) return finish();
  try {
    const w = (worker ??= startWorker(url, { name: 'blockyard-terrain-preview' }));
    w.onerror = w.onmessageerror = fail;
    w.onmessage = (e: MessageEvent<GroundOutput>) => finish(e.data);
    timer = setTimeout(fail, 12000);
    // Keep the small input for a worker-start failure. Only the large GPU
    // buffers need to move by transfer.
    w.postMessage(job.input);
  } catch {
    fail();
  }
}
