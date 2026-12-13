import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { MicroModel } from '../../art/micro/model';
import {
  animationNames,
  limits,
  loop,
  origin,
  paintColor,
  readDesign,
  timeline,
  type Design,
  type Part,
  type Pose,
  type XYZ,
} from './design';

const rotation = (v: XYZ = origin) =>
  new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(v[0]), MathUtils.degToRad(v[1]), MathUtils.degToRad(v[2]), 'XYZ'));
const one = new Vector3(1, 1, 1);

function frames(source: Pose[], duration: number, unit: number, local: Vector3, rest: Quaternion) {
  const pose = (frame: Pose) => ({
    at: frame.at,
    position: new Vector3(...(frame.move ?? origin)).divideScalar(unit).add(local),
    rotation: rest.clone().multiply(rotation(frame.rotate)).normalize(),
  });
  const keys = [...source];
  if (keys.length) {
    if (keys[0].at !== 0) keys.unshift({ at: 0 });
    if (keys[keys.length - 1].at !== duration) keys.push({ ...keys[0], at: duration });
  }
  return keys.map(pose);
}

function buildMesh(design: Design, part: Part, left: number) {
  const unit = design.unit;
  const model = new MicroModel(1);
  for (const [x, y, z, w, h, d, color] of part.boxes) model.box(x + w * 0.5, y, z + d * 0.5, w, h, d, paintColor(design.finish, color));
  const { positions, normals, indices, uvs, pixels, height } = model.mesh(left);
  const bounds = new Box3();
  const point = new Vector3();
  const colors = new Float32Array(positions.length);
  for (let i = 0, v = 0; i < positions.length; i += 3, v += 2) {
    point.set((positions[i] - part.pivot[0]) / unit, (positions[i + 1] - part.pivot[1]) / unit, (positions[i + 2] - part.pivot[2]) / unit);
    point.toArray(positions, i);
    bounds.expandByPoint(point.fromArray(positions, i));
    // Bake the sculptor's two-colour contact ramp into linear glTF vertex colours.
    const index = 8 * Math.floor(uvs[v + 1] * height);
    const t = uvs[v] * 2 - 0.5;
    for (let j = 0; j < 3; j++) {
      const channel = ((1 - t) * pixels[index + j] + t * pixels[index + j + 4]) / 255;
      colors[i + j] = channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    }
  }
  return { positions, normals, colors, indices, bounds };
}

export type Joint = ReturnType<typeof buildMesh> & {
  id: string;
  parent: number;
  local: Vector3;
  rest: Quaternion;
  track: ReturnType<typeof frames>;
};

/** The inspector and drag preview use the same local offset and XYZ rest rotation
 * as a saved key. The unposed child pivot is relative to the parent's pivot. */
export function poseJoint(part: Joint, pose: Pose, unit: number, position: Vector3, orientation: Quaternion) {
  position
    .set(...(pose.move ?? origin))
    .divideScalar(unit)
    .add(part.local);
  orientation.copy(part.rest).multiply(rotation(pose.rotate)).normalize();
}
export interface Rig {
  design: Design;
  parts: Joint[];
  triangles: number;
  clip: string;
  duration: number;
  animated: boolean;
}

/** Select another motion without remeshing. An explicit null is the bind pose. */
export function withClip(rig: Rig, name: string | null): Rig {
  if (name && rig.clip === name) return rig;
  const motion = name === null ? undefined : timeline(rig.design, name);
  const duration = motion?.duration ?? rig.design.duration;
  const byPart = new Map(motion?.tracks.map((track) => [track.part, track.keys]));
  const parts = rig.parts.map((p) => ({
    ...p,
    track: frames(byPart.get(p.id) ?? [], duration, rig.design.unit, p.local, p.rest),
  }));
  return { ...rig, parts, clip: name ?? '', duration, animated: byPart.size > 0 };
}

/** Reuse vertex buffers across keyframe edits. The previous rig is only used by
 * an open editor and never retained by its history or by the server. */
export function compileModel(input: unknown, previous?: Rig, clip?: string): Rig {
  const design = readDesign(input);
  let triangles = 0;
  const same = previous && previous.design.finish === design.finish && previous.design.unit === design.unit;
  const parts = design.parts.map((p, i): Joint => {
    const before = same && previous.design.parts[i];
    const reuse =
      before &&
      before.pivot.every((n, j) => n === p.pivot[j]) &&
      before.boxes.length === p.boxes.length &&
      before.boxes.every((b, j) => b.every((v, k) => v === p.boxes[j][k]));
    const mesh = reuse ? previous!.parts[i] : buildMesh(design, p, limits.triangles - triangles);
    triangles += mesh.indices.length / 3;
    if (triangles > limits.triangles) throw Error('Use up to ' + limits.triangles + ' triangles per model.');
    const parent = design.parts.findIndex((other) => other.id === p.parent);
    const local = new Vector3(...p.pivot).sub(new Vector3(...(design.parts[parent]?.pivot ?? origin))).divideScalar(design.unit);
    return { ...mesh, id: p.id, parent, local, rest: rotation(p.rotate), track: [] };
  });
  return withClip(
    { design, parts, triangles, clip: '', duration: design.duration, animated: false },
    clip ?? animationNames(design)[0] ?? loop,
  );
}

export function atTime(part: Joint, time: number, position: Vector3, orientation: Quaternion) {
  const keys = part.track;
  if (!keys.length) {
    position.copy(part.local);
    orientation.copy(part.rest);
    return;
  }
  let i = 1;
  while (i < keys.length - 1 && time > keys[i].at) i++;
  const a = keys[i - 1],
    b = keys[i];
  const f = MathUtils.clamp((time - a.at) / (b.at - a.at), 0, 1);
  position.lerpVectors(a.position, b.position, f);
  orientation.slerpQuaternions(a.rotation, b.rotation, f);
}

/** A new timeline key starts at the interpolated pose, with rotation relative to rest. */
export function poseAt(rig: Rig, index: number, at: number): Pose {
  const joint = rig.parts[index];
  const pos = new Vector3(),
    q = new Quaternion();
  atTime(joint, at, pos, q);
  const v = pos.sub(joint.local).multiplyScalar(rig.design.unit);
  const e = new Euler().setFromQuaternion(joint.rest.clone().invert().multiply(q), 'XYZ');
  const clean = (v: number) => Math.round(v * 1000) / 1000 || 0;
  const degrees = (v: number) => clean(MathUtils.radToDeg(v));
  return { at, move: [clean(v.x), clean(v.y), clean(v.z)], rotate: [degrees(e.x), degrees(e.y), degrees(e.z)] };
}

/** World-space matrices for the server thumbnail, editor picking and motion bounds. */
export function matrices(rig: Rig, time: number) {
  const result: Matrix4[] = [];
  const position = new Vector3(),
    rotation = new Quaternion();
  function solve(index: number): Matrix4 {
    if (result[index]) return result[index];
    const part = rig.parts[index];
    atTime(part, time, position, rotation);
    const m = new Matrix4().compose(position, rotation, one);
    if (part.parent !== -1) m.premultiply(solve(part.parent));
    return (result[index] = m);
  }
  for (let i = 0; i < rig.parts.length; i++) solve(i);
  return result;
}

export function rigBounds(rig: Rig, time = 0) {
  const transforms = matrices(rig, time);
  const bounds = new Box3();
  rig.parts.forEach((p, i) => bounds.union(p.bounds.clone().applyMatrix4(transforms[i])));
  return bounds;
}
