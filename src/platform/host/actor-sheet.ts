import { Euler, Matrix4, Vector3 } from 'three';
import { teamPortrait, type ActorGesture } from '../api/actors';
import { underHat, type CharacterLook } from '../character/look';
import { buildCharacter } from '../character/build';
import { characterPortrait, characterRig, skinIndices, posedVertices } from '../character/pose';
import { gestures } from '../character/gestures';
import { renderSheet, type View } from './model-sheet';
import { propMesh } from '../character/prop-mesh';
import type { CosmeticDef } from '../api/types';

/** Sample the live avatar skeleton without a browser or a user-supplied program.
 * Only built-in gestures and the generated atlas are eligible for this preview. */
export function actorSheet(
  look: CharacterLook,
  pose?: ActorGesture,
  time?: number,
  view: View = 'iso',
  image = true,
  item?: CosmeticDef,
  distant = false,
) {
  const clip = gestures.find((c) => c.name === pose);
  const duration = clip && Math.round(clip.duration * 1000) / 1000;
  if (time !== undefined && duration !== undefined && time > duration)
    throw Error('Choose a time within the ' + duration + ' second gesture.');
  const times = time !== undefined
    ? [time]
    : pose === 'lineup'
      ? [0, 1, 2, 3].map((i) => teamPortrait(i).time!)
      : duration
        ? [0.04, 0.29, 0.53, 0.79].map((t) => Math.round(duration * t * 1000) / 1000)
        : [0];
  const info = { view, times, ...(clip ? { pose, duration } : {}) };
  if (!image) return info;
  const back = item?.slot === 'back';
  const worn = item?.model ? propMesh(item.model, distant) : undefined;
  const m = buildCharacter(underHat(look, item), distant),
    { nodes, root, skeleton, extras } = characterRig(m);
  const joint = back ? 'chest' : 'head';
  const size = (back ? m.wear.bodyWidth : m.wear.headWidth) * 2;
  const origin = new Vector3(...(back ? m.wear.back : m.wear.top)).sub(new Vector3(...m.joints[joint]));
  const mount = new Matrix4()
    .makeRotationY(back ? Math.PI : 0)
    .setPosition(origin)
    .scale(new Vector3(size, size, size));
  const player = characterPortrait(root, nodes, extras);
  const mesh = m.distant ?? m;
  const bones = skinIndices(mesh);
  const turn = new Matrix4().makeRotationFromEuler(
    new Euler(view === 'iso' ? 0.13 : 0, view === 'back' ? Math.PI : view === 'side' ? -Math.PI / 2 : view === 'iso' ? 0.29 : 0, 0, 'XYZ'),
  );
  const texture = { atlas: m.atlas, uv: mesh.uv };
  try {
    const frames = times.map((t) => {
      player.sample(t, pose);
      root.updateMatrixWorld(true);
      skeleton.update();
      const { positions, normals } = posedVertices(mesh, bones, skeleton);
      const body = { texture, matrix: turn, positions, normals, indices: mesh.index };
      if (!worn) return [body];
      return [
        body,
        {
          texture: { uv: worn.uv, atlas: worn.atlas },
          matrix: turn.clone().multiply(nodes[joint].matrixWorld).multiply(mount),
          positions: worn.position,
          normals: worn.normal,
          indices: worn.index,
        },
      ];
    });
    const detail = worn && {
      distant,
      itemTriangles: worn.index.length / 3,
      itemTextureBytes: worn.atlas.albedo.byteLength + worn.atlas.glow.byteLength,
    };
    return { ...info, ...detail, triangles: (mesh.index.length + (worn?.index.length ?? 0)) / 3, image: renderSheet(frames) };
  } finally {
    player.dispose();
    skeleton.dispose();
  }
}
