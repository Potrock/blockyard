import type { ReadPixels } from './mesh-source';

/** Local Studio keeps the GLB on the device, even while sampling a texture. */
export const texturePixels: ReadPixels = async (data, type) => {
  const bitmap = await createImageBitmap(new Blob([data], { type }), { imageOrientation: 'none' });
  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
};
