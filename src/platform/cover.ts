/** An optional root file overrides a template image. It is served as an
 * ordinary content-addressed asset and never imported by gameplay code. */
export const coverFile = 'blockyard.cover.jpg';
export const coverLimit = 512 * 1024;
export const coverTemplates = ['isles','jumps','hunt','rover','sprint','world','postbird'] as const;

/** The story starter is a regular Open world once it reaches Studio. */
export function coverName(project?: { template?: unknown; testPreset?: unknown }) {
  const name = project?.template === 'world' && project.testPreset === 'postbird' ? 'postbird' : project?.template;
  return coverTemplates.find(id => id === name);
}

export function templateCover(template: unknown) {
  return typeof template === 'string' && coverTemplates.some((id) => id === template)
    ? '/studio/templates/' + template + '.webp' : undefined;
}

/** Read a JPEG frame header without allocating a decoded image on the host.
 * Reject oversized dimensions even in a very small compressed file. */
export function checkCover(bytes: Uint8Array) {
  const n = bytes.length;
  if (n > coverLimit) throw Error('The cover needs to be a JPEG up to 512 KB.');
  if (n > 12 && bytes[0] === 255 && bytes[1] === 216 && bytes[n-2] === 255 && bytes[n-1] === 217) {
    const u16 = (i: number) => bytes[i]*256 + bytes[i+1];
    let size: {width:number; height:number} | undefined;
    for (let i = 2; i < n - 4;) {
      if (bytes[i++] !== 255) break;
      while (i < n && bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (i+2 > n) break;
      const length = u16(i);
      if (length < 2 || i+length > n-2) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (size || length < 11 || bytes[i+2] !== 8) break;
        const width = u16(i+5), height = u16(i+3);
        if (width < 32 || height < 32 || width > 2560 || height > 2560 || width*height > 4*1024*1024)
          throw Error('Use a cover up to 4 megapixels, with each edge between 32 and 2,560 pixels.');
        size = { width,height };
      }
      if (marker === 0xda && size && i+length < n-2) return size;
      i += length;
    }
  }
  throw Error('Choose a valid JPEG for the game cover.');
}

export function coverBytes(data: string) {
  if (typeof data !== 'string' || data.length > Math.ceil(coverLimit/3)*4) throw Error('Choose a JPEG up to 512 KB.');
  const text = atob(data);
  if (btoa(text) !== data) throw Error('Invalid JPEG base64.');
  const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0));
  checkCover(bytes);
  return bytes;
}
