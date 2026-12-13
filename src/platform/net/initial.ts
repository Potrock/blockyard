import { inflateSync } from 'fflate';
import { decode } from './codec';
import type { HostEvent, WireBatch } from './protocol';

export const MAX_CONTENT_BYTES = 8 * 1024 * 1024;

/** Read only the room's opening message. Never decompress client commands. */
export function initialEvents(batch: WireBatch): HostEvent[] {
  if (!batch.content) return batch.events;
  const { bytes, data } = batch.content;
  if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_CONTENT_BYTES || !(data instanceof Uint8Array) || data.length >= bytes)
    throw new Error('Invalid room content size');
  const plain = inflateSync(data, { out: new Uint8Array(bytes) });
  if (plain.length !== bytes) throw new Error('Incomplete room content');
  const definitions = decode<HostEvent[]>(new TextDecoder().decode(plain));
  if (!Array.isArray(definitions) || !definitions.every(e => e?.t === 'content')) throw new Error('Invalid room definitions');
  return [...definitions, ...batch.events];
}
