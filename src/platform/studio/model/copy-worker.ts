import { modelBytes } from './glb';
import { importMesh, type ImportedMesh } from './mesh-source';
import { compileModel } from './rig';
import { texturePixels } from './texture-pixels';
import { voxelCopy, type CopySettings } from './voxel-copy';

export type Request = { glb: string } | { id: number; identity: { id: string; name: string }; settings: CopySettings };
export type Response =
  | { triangles: number }
  | { id: number; error: string }
  | { id: number; copy: ReturnType<typeof voxelCopy>; bytes: ArrayBuffer };

// Each dialog owns one worker. Keep the decoded mesh here across slider
// changes and transfer only the small GLB for the preview back to the UI.
const port = self as unknown as DedicatedWorkerGlobalScope;
let mesh: ImportedMesh | undefined;
port.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if ('glb' in data) {
      mesh = await importMesh(data.glb, texturePixels);
      port.postMessage({ triangles: mesh.triangles } satisfies Response);
      return;
    }
    if (!mesh) throw Error('Wait for the model to open.');
    const copy = voxelCopy(mesh, data.identity, data.settings);
    const bytes = modelBytes(compileModel(copy.design)).buffer;
    port.postMessage({ id: data.id, copy, bytes } satisfies Response, [bytes]);
  } catch (error) {
    port.postMessage({
      id: 'id' in data ? data.id : 0,
      error: error instanceof Error ? error.message : 'Could not read this model.',
    } satisfies Response);
  }
};
