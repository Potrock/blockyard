import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import {
  applyBrush,
  coordinates,
  footprint,
  owner,
  packCells,
  sculptModel,
  type Brush,
  type Stroke,
} from '../../src/platform/studio/model/sculpt';
import { example } from '../../src/platform/studio/model/examples';
import { ModelSession } from '../../src/platform/studio/model/session';
import { compileModel } from '../../src/platform/studio/model/rig';
import { editableDesign, packFile } from '../../src/platform/studio/model/glb';
import type { Block, Paint, Part, XYZ } from '../../src/platform/studio/model/design';

// A deliberately simple voxel implementation, independent of the box boolean operations.
function voxels(boxes: Block[]) {
  const result = new Map<string, Paint>();
  for (const [x, y, z, w, h, d, c] of boxes) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) result.set([x + i, y + j, z + k].join(), c);
  }
  return result;
}
function testSolidEdits() {
  let seed = 48132;
  const rand = (n: number) => Math.floor(n * ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
  const point = (): XYZ => [rand(11) - 5, rand(11) - 5, rand(11) - 5];
  for (let pass = 0; pass < 80; pass++) {
    const part: Part = {
      id: 'body',
      pivot: [0, 0, 0],
      boxes: [
        [-2, -5, -4, 7, 8, 10, 'dark'],
        [-4, -3, -3, 7, 3, 10, 'trim'],
        [-1, -1, -1, 5, 4, 4, 'glow'],
      ],
    };
    const expected = voxels(part.boxes);
    for (const tool of ['add', 'paint', 'erase'] as const) {
      const brush: Brush = {
        tool,
        shape: (['line', 'box', 'ellipsoid'] as const)[rand(3)],
        ...(tool === 'erase' ? {} : { paint: '#ff0123' }),
      };
      const cells = footprint(brush, point(), point());
      let updates = 0;
      for (const k of cells) {
        const key = coordinates(k).join(),
          before = expected.get(key);
        if (tool === 'erase') expected.delete(key);
        else if ((tool === 'add') === !before) expected.set(key, brush.paint!);
        if (before !== expected.get(key)) updates++;
      }
      equal(applyBrush(part, brush, cells), updates);
      deepStrictEqual(voxels(part.boxes), expected);
    }
  }
}
export default function sculpt() {
  const brush: Brush = { tool: 'add', paint: 'dark', mirror: { axis: 'x', plane: 0 } };
  const a = footprint(brush, [0, 0, 0], [3, 0, 0]);
  equal(a.size, 8);
  deepStrictEqual(packCells(a, 'dark'), [[-4, 0, 0, 8, 1, 1, 'dark']]);
  deepStrictEqual([...footprint({ ...brush, mirror: { axis: 'x', plane: 0.5 } }, [0, 1, 0])].map(coordinates), [[0, 1, 0]]);
  const corners = footprint({ tool: 'erase' }, [-128, -128, -128], [127, 127, 127]);
  equal(corners.size, 256);
  deepStrictEqual([...corners].map(coordinates).at(-1), [127, 127, 127]);
  const sphere = footprint({ tool: 'add', shape: 'ellipsoid' }, [-1, -1, -1], [1, 1, 1]);
  equal(sphere.size, 19);
  const stroke: Stroke = { tool: 'erase', shape: 'box', from: [-1, 3, -4], to: [0, 4, 3], part: 'body' };
  const input = example('blank');
  const { design, changed } = sculptModel(input, [stroke]);
  equal(changed, 32);
  equal(owner(design.parts[0].boxes, [0, 4, 0]), -1);
  equal(voxels(design.parts[0].boxes).size, 480);
  deepStrictEqual(editableDesign(packFile(compileModel(design)).glb), design);
  deepStrictEqual(input, example('blank'));
  throws(() => sculptModel(input, [stroke, { ...stroke, part: 'not-a-part' }]), /Stroke 2/);
  deepStrictEqual(input, example('blank'));
  throws(() => sculptModel(input, [{ ...stroke, from: [-4, 0, -4], to: [3, 7, 3] }]), /Keep at least one/);
  throws(() => footprint({ ...brush, mirror: { axis: 'x', plane: 0.3 } }, [1, 2, 3]), /Mirror/);
  throws(() => footprint({ ...brush, size: 3 }, [127, 0, 0]), /outside/);
  throws(() => footprint({ ...brush, shape: 'box' }, [0, 0, 0], [96, 96, 96]), /volume/);
  const session = new ModelSession(example('koi'));
  const original = structuredClone(session.design);
  equal(session.dirty, false);
  const spot = footprint(brush, [1, 8, 13]);
  const ink: Brush = { ...brush, tool: 'paint', paint: '#a446ab' };
  equal(session.sculpt(0, ink, spot), 2);
  ok(session.dirty);
  const next = session.design;
  deepStrictEqual(original.parts.slice(1), next.parts.slice(1));
  deepStrictEqual(original.parts[0].keys, next.parts[0].keys);
  deepStrictEqual(editableDesign(packFile(session.rig).glb), next);
  session.undo();
  equal(session.dirty, false);
  deepStrictEqual(session.design, original);
  throws(
    () => session.sculpt(0, { tool: 'erase' }, footprint({ tool: 'erase', shape: 'box' }, [-8, 4, -10], [7, 19, 14])),
    /Keep at least one/,
  );
  ok(session.canRedo);
  session.undo(true);
  ok(session.dirty);
  deepStrictEqual(session.design, next);
  testSolidEdits();
}
