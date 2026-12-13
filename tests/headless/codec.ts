import { decode, encode } from '../../src/platform/net/codec';
import { throws, deepStrictEqual } from 'node:assert';
import { InitialContent } from '../../src/platform/host/initial';
import { initialEvents, MAX_CONTENT_BYTES } from '../../src/platform/net/initial';
import type { HostEvent, WireBatch } from '../../src/platform/net/protocol';
import { check } from './_harness';

/** What crosses a socket comes out as it went in: typed arrays, odd numbers, gaps in lists. */
export default function codec() {
  const msg = { args: ['hit', undefined, null, 3], n: [Infinity, -Infinity, NaN], px: new Uint8Array([1, 2, 255]), cells: new Int16Array([-1, 7]), gone: undefined };
  const back = decode<typeof msg>(encode(msg));
  check(back.args.length === 4 && back.args[1] === undefined && back.args[2] === null && back.args[3] === 3, `lists keep undefined apart from null: ${JSON.stringify(back.args)}`);
  check(back.n[0] === Infinity && back.n[1] === -Infinity && Number.isNaN(back.n[2]), 'infinities and NaN');
  check(back.px instanceof Uint8Array && back.px.join() === '1,2,255' && back.cells instanceof Int16Array && back.cells.join() === '-1,7', 'typed arrays');
  check(!('gone' in back), 'undefined properties stay absent');
  const art: HostEvent = { t: 'content', def: { kind: 'atlas', name: '港 🎨', source: { width: 128, height: 128, pixels: new Uint8Array(128 * 128 * 4).fill(234) } } };
  const next: HostEvent = { t: 'content', def: { kind: 'model', id: 3, opts: {}, blueprint: { origin: { x: -1, y: 3, z: -7 }, size: { x: 3, y: 1, z: 1 }, palette: ['stone'], cells: new Int16Array([0, 0, -1]) } } };
  const one: HostEvent[] = [art, { t: 'ready' }, { t: 'reply', id: 1, value: 'first' }];
  const two: HostEvent[] = [art, { t: 'ready' }, { t: 'reply', id: 2, value: 'second' }];
  const batch = new InitialContent();
  const a = batch.prepare(one);
  const b = batch.prepare(two);
  check(a.content !== undefined && a.content === b.content && encode(a).length < encode(one).length / 8, 'reuse only the public definitions');
  const restore = (data: Pick<WireBatch, 'content' | 'events'>) => initialEvents(decode<WireBatch>(encode({ ...data, time: 1 })));
  deepStrictEqual(restore(a), one);
  deepStrictEqual(restore(b), two);
  const changed: HostEvent[] = [art, next, { t: 'ready' }];
  deepStrictEqual(restore(batch.prepare(changed)), changed);
  deepStrictEqual(restore({ events: one }), one);
  check(!batch.prepare([next]).content, 'tiny intros remain plain');
  const swapped: HostEvent[] = [next, art, { t: 'ready' }];
  deepStrictEqual(restore(batch.prepare(swapped)), swapped);
  deepStrictEqual(restore(batch.prepare([art, art, { t: 'ready' }])), [art, art, { t: 'ready' }]);
  throws(() => restore({ content: { bytes: MAX_CONTENT_BYTES + 1, data: new Uint8Array(2) }, events: [] }));
  throws(() => restore({ content: { ...a.content!, bytes: a.content!.bytes + 1 }, events: [] }));
}
