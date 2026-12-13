import { groundGeometry, type GroundInput } from '../studio/ground-geometry';

self.onmessage = ({ data }: MessageEvent<GroundInput>) => {
  const mesh = groundGeometry(data);
  self.postMessage(mesh, { transfer: Object.values(mesh).map((values) => values.buffer) });
};
