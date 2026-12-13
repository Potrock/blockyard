import type { MessagePort, Worker } from 'node:worker_threads';
import { importMesh } from '../studio/model/mesh-source';
import { compileModel } from '../studio/model/rig';
import { voxelCopy, type CopySettings } from '../studio/model/voxel-copy';
import { modelSheet } from './model-sheet';
import { texturePixels } from './texture-pixels';
import { handSheet, type HandJob } from './hand-sheet';
import { prepareSize } from '../studio/model/size-sheet';
import type { SizeJob } from '../studio/model/size-source';
import { pngImage } from './png';

export type VoxelWorkerData = { voxelWorker: true };
export type StartVoxelWorker = (data: VoxelWorkerData) => Worker;

export interface CopyJob {
  glb: string;
  identity: { id: string; name: string };
  settings: CopySettings & { view?: 'front' | 'back' | 'iso' | 'side'; image?: boolean; includeDesign?: boolean };
}

async function convert({ glb, identity, settings }: CopyJob) {
  const mesh = await importMesh(glb, texturePixels);
  const { design, ...summary } = voxelCopy(mesh, identity, settings);
  const rig = compileModel(design);
  return {
    ...summary,
    id: design.id,
    ...(settings.includeDesign === false ? {} : { design }),
    ...(settings.image === false ? { triangles: rig.triangles } : modelSheet(rig, settings.view, 0)),
  };
}
async function compareSize({ source, look, ...options }: SizeJob) {
  const render = await prepareSize(source, look, texturePixels);
  const { frame, ...report } = render(options);
  if (!frame) return report;
  const { width, height, rgba } = frame;
  const stride = 4 * width;
  const bytes = Buffer.alloc((stride + 1) * height);
  for (let i = 0; i < height; i++)
    bytes.set(rgba.subarray(stride * i, stride * (i + 1)), i * (stride + 1) + 1);
  return { ...report, image: pngImage(width, height, bytes) };
}
type Job = CopyJob | HandJob | SizeJob;
function processJob(job: Job) {
  if (!('kind' in job)) return convert(job);
  return job.kind === 'size' ? compareSize(job) : handSheet(job);
}
type Result = Awaited<ReturnType<typeof processJob>>;
type Reply = { result: Result } | { error: string };

export async function serveVoxelWorker(port: MessagePort) {
  await new Promise<void>((done) => {
    port.once('close', done);
    port.on('message', async (job: Job) => {
      try {
        port.postMessage({ result: await processJob(job) } satisfies Reply);
      } catch (e) {
        port.postMessage({ error: e instanceof Error ? e.message : 'Could not read the mesh.' } satisfies Reply);
      }
    });
  });
}

interface Task {
  account: string;
  job: Job;
  resolve: (result: Result) => void;
  reject: (error: Error) => void;
}

/** One lazy worker per host, with one outstanding request per creator.
 * Keep the expensive sampling, meshing and PNG encoding off the socket
 * thread. Drop the worker after a short idle interval to free its heap. */
export class VoxelCopies {
  private worker?: Worker;
  private timer?: NodeJS.Timeout;
  private tasks: Task[] = [];
  private closed = false;
  constructor(private start?: StartVoxelWorker) {}

  run(account: string, job: CopyJob): ReturnType<typeof convert>;
  run(account: string, job: HandJob): ReturnType<typeof handSheet>;
  run(account: string, job: SizeJob): ReturnType<typeof compareSize>;
  async run(account: string, job: Job): Promise<Result> {
    if (this.closed) throw Error('The editor is closing.');
    if (!this.start) return processJob(job);
    if (this.tasks.length >= 4 || this.tasks.some((t) => t.account === account))
      throw Error('The model preview worker is busy. Try again in a few seconds.');
    return new Promise((resolve, reject) => {
      this.tasks.push({ account, job, resolve, reject });
      if (this.tasks.length === 1) this.next();
    });
  }

  private next() {
    clearTimeout(this.timer);
    if (!this.tasks.length) {
      this.timer = setTimeout(() => this.stop(), 30000).unref();
      return;
    }
    try {
      if (!this.worker) {
        const w = (this.worker = this.start!({ voxelWorker: true }));
        w.on('message', (reply: Reply) => {
          if (w !== this.worker) return;
          const task = this.tasks.shift()!;
          if ('error' in reply) task.reject(Error(reply.error));
          else task.resolve(reply.result);
          this.next();
        });
        const failed = () => {
          if (w === this.worker) this.failed('The model preview stopped. Try a smaller model.');
        };
        w.once('error', failed);
        w.once('exit', failed);
      }
      this.timer = setTimeout(() => this.failed('The model took too long to render. Try a smaller mesh.'), 15000).unref();
      this.worker.postMessage(this.tasks[0].job);
    } catch {
      this.failed('Could not start the model preview.');
    }
  }

  private failed(message: string) {
    this.stop();
    this.tasks.shift()?.reject(Error(message));
    if (this.tasks.length) this.next();
  }

  private stop() {
    clearTimeout(this.timer);
    const worker = this.worker;
    this.worker = undefined;
    void worker?.terminate();
  }

  close() {
    this.closed = true;
    this.stop();
    for (const task of this.tasks.splice(0)) task.reject(Error('The editor is closing.'));
  }
}
