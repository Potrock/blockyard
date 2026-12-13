import { MicroModel, type MicroSnapshot } from '../art/micro/model';

self.onmessage = ({ data }: MessageEvent<MicroSnapshot>) => {
  try {
    const mesh = MicroModel.restore(data).mesh();
    const buffers = [mesh.positions.buffer, mesh.normals.buffer, mesh.uvs.buffer, mesh.indices.buffer, mesh.pixels.buffer];
    if (mesh.emissive) buffers.push(mesh.emissive.buffer);
    self.postMessage({ mesh }, { transfer: buffers });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Sculpture did not compile' });
  }
};
