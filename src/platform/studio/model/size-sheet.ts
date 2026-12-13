import { Box3, Euler, Matrix4, Vector3 } from 'three';
import { colors } from '../../api/materials';
import { packModel } from '../../api/pack-model';
import { buildCharacter } from '../../character/build';
import { characterPortrait, characterRig, posedVertices, skinIndices } from '../../character/pose';
import type { CharacterLook } from '../../character/look';
import { bake, cellKey, Palette, quadMesh, Voxels } from '../../character/voxels';
import { importMesh, type ReadPixels, type Surface } from './mesh-source';
import { raster, type PaintedMesh } from './raster';
import { sizeRuler } from './size-ruler';
import type { SizeSource, SizeOptions, SizeView } from './size-source';

const width = 864,
  height = 512;
const round = (n: number) => (Math.round(n * 10000) + 0) / 10000;
const dimensions = (v: Vector3) => v.toArray().map(round);
type Model = { meshes: (PaintedMesh | Surface)[]; bounds: Box3; warnings: string[] };

async function load(source: SizeSource, decode: ReadPixels): Promise<Model> {
  if ('glb' in source) {
    const { surfaces, bounds, warnings } = await importMesh(source.glb, decode);
    return { meshes: surfaces, bounds, warnings };
  }
  // Use scene units and the same bottom-centre pivot as scene placement.
  // Normalized pieces do not overlap, even for heavily painted recipes.
  const { w, h, d, unit, pieces } = packModel(source.recipe, source.finish);
  const vox = new Voxels(),
    palette = new Palette(),
    cells = vox.part('prop');
  for (const [x, y, z, a, b, c, block] of pieces) {
    if (!palette.colours.has(block)) palette.add(block, colors[block], { vary: 0.045 });
    for (let j = y; j < y + b; j++)
      for (let k = z; k < z + c; k++) {
        const row = cellKey(x, j, k);
        for (let i = 0; i < a; i++) cells.set(row + i, block);
      }
  }
  const atlas = bake(vox, palette);
  const mesh = { ...quadMesh(atlas.quads, unit), atlas };
  const halfW = (w * unit) / 2,
    halfD = (d * unit) / 2;
  for (let i = 0; i < mesh.position.length; i += 3) {
    mesh.position[i] -= halfW;
    mesh.position[i + 2] -= halfD;
  }
  const bounds = new Box3(new Vector3(-halfW, 0, -halfD), new Vector3(halfW, h * unit, halfD));
  return { meshes: [mesh], bounds, warnings: [] };
}

function referenceFigure(look: CharacterLook): Model {
  const body = buildCharacter(look);
  const { root, nodes, extras, skeleton } = characterRig(body);
  const player = characterPortrait(root, nodes, extras);
  try {
    player.sample(0.38);
    root.updateMatrixWorld(true);
    skeleton.update();
    const { positions: position, normals: normal } = posedVertices(body, skinIndices(body), skeleton);
    const { index, uv, atlas } = body;
    return { meshes: [{ position, normal, uv, index, atlas }], bounds: new Box3().setFromArray(position), warnings: [] };
  } finally {
    player.dispose();
    skeleton.dispose();
  }
}

// Place both on a common floor. Rotate around the centre of each footprint
// so an eccentric source origin doesn't make the prop orbit the viewer.
function subject(model: Model, scale: number, yaw: number, pitch: number) {
  const foot = model.bounds.getCenter(new Vector3());
  foot.y = model.bounds.min.y;
  const matrix = new Matrix4()
    .makeRotationFromEuler(new Euler(pitch, yaw, 0))
    .scale(new Vector3(scale, scale, scale))
    .multiply(new Matrix4().makeTranslation(-foot.x, -foot.y, -foot.z));
  const box = model.bounds.clone().applyMatrix4(matrix);
  return { matrix, box, meshes: model.meshes, foot, span: box.max.x - box.min.x };
}

type Shadow = [number, number, number];
/** Ground grid and soft contact shadows. No floor material or geometry is
 * written back into either model. All distances are in screen pixels here. */
function background(pixelsPerMetre: number, floor: number, shadows: Shadow[], grid: number, step: number) {
  const cell = grid * pixelsPerMetre;
  const mid = width / 2;
  const vertical = Array.from({ length: width }, (_, x) => Math.abs((x - mid) / cell - Math.round((x - mid) / cell)) * cell < 0.7);
  const rows = Array.from({ length: height }, (_, y) => {
    const z = y - floor;
    const spacing = z > 0 ? cell * 0.29 : step;
    const line = Math.abs(z / spacing - Math.round(z / spacing)) * spacing < 0.7;
    const tone = (z > 0 ? 68 - Math.min(26, z * 0.25) : 33 + (y / height) * 22) + (line ? 15 : 0);
    return { tone, line, z };
  });
  return (x: number, y: number) => {
    const { tone, line, z } = rows[y];
    let base = tone + (vertical[x] && !line ? 12 : 0);
    if (Math.abs(z) < 1) base += 14;
    if (Math.abs(z) < height * 0.32)
      for (const [center, rx, ry] of shadows) {
        const f = 1 - ((x - center) / rx) ** 2 - (z / ry) ** 2;
        if (f > 0) base -= 40 * f * f;
      }
    const n = Math.round(base);
    return (n << 16) | ((n + 11) << 8) | (n + 21);
  };
}

function photo(actor: Model, model: Model, view: SizeView, scale: number) {
  const angled = view === 'iso';
  const pitch = angled ? 0.225 : 0;
  const person = subject(actor, 1, angled ? 0.24 : 0, pitch);
  const item = subject(model, scale, view === 'back' ? Math.PI : view === 'side' ? -Math.PI / 2 : angled ? -0.54 : 0, pitch);
  const top = Math.max(person.box.max.y, item.box.max.y);
  const bottom = Math.min(person.box.min.y, item.box.min.y);
  const tall = top - bottom;
  const gap = Math.max(0.26, Math.min(0.75, (item.span + person.span) * 0.2));
  const span = person.span + item.span + gap;
  const ppm = Math.min((height - 98) / tall, (width - 194) / span);
  const grid = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find((n) => n * ppm > 55) ?? 1000;
  const bottomEdge = (height + (top + bottom) * ppm) / 2;
  const target = raster(width, height, { pixelsPerMetre: ppm });
  const shadows: Shadow[] = [];
  function place(part: typeof item, center: number, id: number) {
    const { matrix, box, meshes } = part;
    matrix.premultiply(new Matrix4().makeTranslation(center, (height / 2 - bottomEdge) / ppm, 0));
    for (const mesh of meshes) target.add(mesh, matrix, id);
    const rx = Math.max(1, part.span * ppm * 0.69);
    shadows.push([width * 0.5 + center * ppm, rx, Math.max(3, Math.min(0.28 * rx, -box.min.y * ppm + 11))]);
  }
  place(person, -(item.span + gap) / 2, 1);
  place(item, (person.span + gap) / 2, 2);
  const rise = ppm * Math.cos(pitch);
  const bg = background(ppm, bottomEdge, shadows, grid, rise * grid);
  const { pixels, owner } = target;
  const rgba = new Uint8ClampedArray(width * height * 4);
  let seen = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const row = 4 * y * width + 2 * x;
      const ground = bg(x, y);
      let red = 0,
        green = 0,
        blue = 0;
      for (let i = 0; i < 4; i++) {
        const k = row + (i & 1) + (i >> 1) * 2 * width;
        const rgb = owner[k] ? pixels[k] : ground;
        if (owner[k] === 2) seen++;
        red += rgb >> 16;
        green += (rgb >> 8) & 255;
        blue += rgb & 255;
      }
      const p = 4 * (y * width + x);
      rgba[p] = (red + 2) >> 2;
      rgba[p + 1] = (green + 2) >> 2;
      rgba[p + 2] = (blue + 2) >> 2;
      rgba[p + 3] = 255;
    }
  const left = Math.min(122, (width - span * ppm) * 0.25);
  sizeRuler(rgba, width, left, bottomEdge, actor.bounds.max.y - actor.bounds.min.y, rise, grid * rise, false);
  sizeRuler(rgba, width, width - left, bottomEdge, scale * (model.bounds.max.y - model.bounds.min.y), rise, grid * rise, true);
  return { width, height, rgba, grid, visiblePixels: Math.round(seen / 4) };
}

export type SizeSheet = Awaited<ReturnType<typeof prepareSize>>;
export type SizeResult = ReturnType<SizeSheet>;
/** One parse per open viewer. Measurements are exact bounds of indexed
 * geometry in the authored rest pose, including GLB scene transforms. */
export async function prepareSize(source: SizeSource, look: CharacterLook, decode: ReadPixels) {
  const model = await load(source, decode);
  const size = model.bounds.getSize(new Vector3());
  const point = model.bounds.getCenter(new Vector3());
  point.y = model.bounds.min.y;
  if (
    !size.toArray().every(Number.isFinite) ||
    !point.toArray().every(Number.isFinite) ||
    Math.max(...size.toArray()) > 10000 ||
    point.length() > 1e7
  )
    throw Error('Use a model in metres, close to its origin and up to 10 km across.');
  const actor = referenceFigure(look);
  const avatarHeight = actor.bounds.max.y - actor.bounds.min.y;
  return ({ view = 'iso', scale = 1, image = true }: SizeOptions = {}) => {
    if (!Number.isFinite(scale) || scale < 0.25 || scale > 3) throw Error('Choose a scene scale from 0.25 to 3.');
    const metres = size.clone().multiplyScalar(scale);
    const placement = point.clone().multiplyScalar(-scale);
    const data = image ? photo(actor, model, view, scale) : undefined;
    const warnings = [...model.warnings];
    if (Math.abs(placement.y) > 0.005)
      warnings.push(
        'The original pivot is ' +
          Math.abs(round(placement.y)) +
          ' m ' +
          (placement.y > 0 ? 'above' : 'below') +
          ' the base at this scale.',
      );
    if (data && data.visiblePixels < 20)
      warnings.push('The model is barely visible at this scale. Check the units, opacity and viewing angle.');
    return {
      asset: source.key,
      name: source.name,
      view,
      scale,
      metres: dimensions(metres),
      avatarHeight: round(avatarHeight),
      heightRatio: round(metres.y / avatarHeight),
      baseOffset: dimensions(placement),
      warnings,
      ...(data ? { gridMetres: data.grid, visiblePixels: data.visiblePixels } : {}),
      frame: data && { width: data.width, height: data.height, rgba: data.rgba },
    };
  };
}
