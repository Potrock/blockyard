import type { ReadPixels } from '../studio/model/mesh-source';

/** Only requested voxel copies and hand previews decode embedded colour maps. Limit the
 * source image and keep at most a 512px sample of each distinct texture. */
export const texturePixels: ReadPixels = async (data) => {
  const { default: sharp } = await import('sharp');
  const { data: pixels, info } = await sharp(data, { limitInputPixels: 4096 ** 2, pages: 1 })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: pixels };
};
