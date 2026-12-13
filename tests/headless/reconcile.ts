import { ChangeSet, Text } from '@codemirror/state';
import { reconcile, textEdits } from '../../src/platform/studio/reconcile';
import { previewSample, type PreviewSample } from '../../src/platform/preview';
import { check } from './_harness';

export default function reconcileSources() {
  const merge = (base: string, mine: string, other: string, wanted: string) => {
    for (const [one, two] of [[mine, other], [other, mine]]) {
      const result = reconcile(base, one, two);
      check(!result.conflicts.length && result.text() === wanted, 'independent changes merge in either order');
    }
  };
  merge('a\nb\nc', 'A\nb\nc', 'a\nb\nC', 'A\nb\nC');
  merge('a\nb\nc', 'A\nb\nc', 'a\nB\nc', 'A\nB\nc');
  merge('a\nb\nc', 'a\nB\nc\n', 'x\na\nB\nc', 'x\na\nB\nc\n');
  merge('a\nb\nc\n', 'a\nc\n', 'a\nb\nc\nd\n', 'a\nc\nd\n');
  merge('a\nb\nc', 'x\na\nb\nc', 'a\nb\nc\n', 'x\na\nb\nc\n');
  merge('a\nb\nc', 'a\nb\nc', 'different\n', 'different\n');
  const overlap = reconcile('a\nb\nc\nd\ne\nf\ng', 'A\nb\nx\nd\nz\nf\ng', 'a\nb\ny\nd\nf\nG');
  check(overlap.conflicts.length === 2 && overlap.conflicts[0].line === 3, 'two overlapping lines to review');
  check(overlap.text(['incoming', 'mine']) === 'A\nb\ny\nd\nz\nf\nG', 'mixed choices retain independent changes');
  check(overlap.text(['mine', 'incoming']) === 'A\nb\nx\nd\nf\nG', 'deletion is distinct from an empty line');
  const insert = reconcile('a\nb', 'a\nfirst\nb', 'a\nsecond\nb');
  check(insert.conflicts.length === 1 && insert.text(['incoming']) === 'a\nsecond\nb', 'same-point insertion requires review');
  const adjacent = reconcile('a\nb\nc', 'A\nB\nc', 'Z\nb\nc');
  check(adjacent.conflicts.length === 1 && adjacent.text(['incoming']) === 'Z\nB\nc', 'conflict does not swallow an adjacent edit');
  const long = 'line\n'.repeat(41000);
  check(reconcile(long, 'X' + long, 'Y' + long).text(['mine']) === 'X' + long, 'oversized file stays intact');
  const apply = (a: string, b: string) => {
    const edits = ChangeSet.of(textEdits(a, b), a.length);
    check(edits.apply(Text.of(a.split('\n'))).toString() === b, 'exact CodeMirror edit round trip');
  };
  const cases = ['', '\n', 'a', 'a\n', 'b\na', 'a\nb\nc', 'a\nb\n\nc\n', '🪵 \n🔥', 'é\na\n🧊'];
  for (const a of cases) for (const b of cases) apply(a, b);
  apply(long, long + 'end');
  let seed = 321;
  const random = (n: number) => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 8) % n;
  const lines = () => Array.from({ length: random(22) }, () => cases[random(cases.length)]).join('\n');
  for (let i = 0; i < 250; i++) apply(lines(), lines());

  const sample: PreviewSample = {
    metrics: { mode: 'playing', fps: 60, cpuMs: 4, drawCalls: 2, triangles: 3, players: 1, entities: 2, health: 20,
      camera: { x: 1, y: 2, z: 3 }, position: null, width: 1280, height: 720 },
    jpeg: '/9j/' + 'A'.repeat(64),
  };
  const untrusted = { ...sample, more: {}, metrics: { ...sample.metrics, chat: 'message', camera: { ...sample.metrics.camera, extra: 77 } } };
  const clean = previewSample(untrusted, false)!;
  check(!clean.jpeg && !('chat' in clean.metrics) && !('extra' in clean.metrics.camera) && !('more' in clean), 'narrow frame message');
  check(previewSample(sample, true)?.jpeg === sample.jpeg, 'image only requested explicitly');
  check(previewSample({ metrics: { ...sample.metrics, backend: 'webgpu' } }, false)?.metrics.backend === 'webgpu', 'renderer included');
  check(!previewSample({ metrics: { ...sample.metrics, backend: 'other' as never } }, false), 'reject unknown renderer values');
  check(!previewSample({ ...sample, jpeg: 'x'.repeat(1700000) }, true), 'large frame payload dropped');
  check(!previewSample({ metrics: { ...sample.metrics, fps: Infinity } }, false), 'non-finite counters dropped');
  console.log('  merge independent edits, resolve overlapping lines, preserve CodeMirror text, filter preview samples');
}
