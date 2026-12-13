import { deflateRawSync } from 'node:zlib';
import { encode } from '../net/codec';
import { MAX_CONTENT_BYTES } from '../net/initial';
import type { HostEvent, WireBatch } from '../net/protocol';

/** Reuse just this room's append-only public definitions. Edits, calls, account
 * state, and each player's own frame stay in their original order outside it. */
export class InitialContent {
  private definitions: HostEvent[] = [];
  private snapshot?: WireBatch['content'];

  prepare(events: HostEvent[]): Pick<WireBatch, 'events' | 'content'> {
    let count = 0;
    while (events[count]?.t === 'content') count++;
    if (!count) return { events };
    if (count !== this.definitions.length || this.definitions.some((entry, i) => events[i] !== entry)) {
      this.definitions = events.slice(0, count);
      this.snapshot = undefined;
      const source = encode(this.definitions);
      if (source.length >= 32768 && source.length <= MAX_CONTENT_BYTES) {
        const bytes = Buffer.byteLength(source);
        if (bytes <= MAX_CONTENT_BYTES) {
          const packed = deflateRawSync(source, { level: 4 });
          // Buffer.toJSON runs before our codec's typed-array replacer.
          if (packed.byteLength * 2 < bytes) this.snapshot = { bytes, data: new Uint8Array(packed) };
        }
      }
    }
    return this.snapshot ? { content: this.snapshot, events: events.slice(count) } : { events };
  }
}
