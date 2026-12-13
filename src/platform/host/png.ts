import { crc32, deflateSync } from 'node:zlib';
// Non-interlaced RGBA with a zero filter byte per scanline. No canvas or browser on the game server.
function pngChunk(type: string, data: Buffer) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(type, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}

export function pngImage(width: number, height: number, image: Buffer) {
  if (image.length !== height * (1 + 4 * width)) throw Error('Invalid PNG scanlines');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const bytes = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(image, { level: 3 })), pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return { type: 'image' as const, mimeType: 'image/png' as const, data: bytes.toString('base64') };
}
