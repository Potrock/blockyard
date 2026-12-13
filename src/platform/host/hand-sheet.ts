import { Box3, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { AssetPack } from '../api/asset-pack';
import { findModel } from '../api/pack-model';
import { handRecipe, readHands, savedHandFit, type HandProp } from '../api/hand-prop';
import { BONES, buildCharacter, type CharacterMesh } from '../character/build';
import type { CharacterLook } from '../character/look';
import {
  HandGait,
  DEFAULT_REACH,
  braceParcel,
  mountProp,
  orient,
  fitProp,
  parcelCenter,
  sampleHands,
  placePalm,
  type HandPose,
} from '../character/hand-motion';
import { PALM_SPAN } from '../character/prop';
import { propMesh } from '../character/prop-mesh';
import { importMesh } from '../studio/model/mesh-source';
import { palmContact } from '../studio/palm-contact';
import { contactOffset, fitSpan, suggestProp } from '../studio/prop-fit';
import { handCanvas, type HandPart } from './hand-canvas';
import { texturePixels } from './texture-pixels';

type Source = { glb: string } | ReturnType<typeof handRecipe>;
interface Placement {
  prop: HandProp;
  fit: 'authored' | 'pack' | 'estimate' | 'choose';
  overrides?: { scale?: number; offset?: HandProp['offset']; angle?: HandProp['angle'] };
  source: Source;
}

export interface HandJob {
  kind: 'hands';
  entries: Placement[];
  look: CharacterLook;
  pose?: HandPose | 'all';
  time?: number;
  portrait?: boolean;
  image?: boolean;
}

/** Only send the worker the two referenced assets. Resolve and validate
 * keys in the caller's game or library before doing any mesh work. */
export function handInputs(packs: AssetPack[], proposed: unknown[], estimate = false): Placement[] {
  const candidates = proposed.map((p) => {
    if (!p || typeof p !== 'object' || 'mount' in p || !('asset' in p) || typeof p.asset !== 'string') return { value: p, auto: false };
    const saved = estimate ? undefined : savedHandFit(packs, p.asset);
    return { value: { ...(saved ?? { mount: 'support' }), ...p }, auto: true, saved };
  });
  const hands = readHands(
    candidates.map((c) => c.value),
    packs,
  );
  return hands.map((prop, i) => {
    const model = findModel(packs, prop.asset);
    const { auto, saved } = candidates[i];
    const requested = proposed[i] as Partial<HandProp>;
    if (
      saved &&
      requested.scale !== undefined &&
      requested.offset === undefined &&
      (saved.mount === 'support' || saved.mount === 'handle' || saved.mount === 'both')
    )
      prop.offset = contactOffset(saved, prop.scale);
    if (saved?.mount === 'both' && requested.scale !== undefined && requested.span === undefined)
      prop.span = fitSpan(((saved.span ?? PALM_SPAN.normal) * prop.scale) / saved.scale);
    return {
      prop,
      fit: saved ? 'pack' : auto ? 'choose' : estimate ? 'estimate' : 'authored',
      overrides:
        auto && !saved && !estimate
          ? {
              scale: requested.scale === undefined ? undefined : prop.scale,
              offset: requested.offset === undefined ? undefined : prop.offset,
              angle: requested.angle === undefined ? undefined : prop.angle,
            }
          : undefined,
      source: model ? { glb: model.glb } : handRecipe(packs, prop.asset),
    };
  });
}

async function prepare({ source, fit, prop, overrides }: Placement) {
  const glb = 'glb' in source;
  const mesh = glb ? await importMesh(source.glb, texturePixels, true) : undefined;
  const recipe = glb ? undefined : source;
  const model = recipe ? propMesh(recipe.model) : undefined;
  const pivot = recipe?.pivot;
  const unit = recipe?.scale ?? 1;
  const bounds = mesh?.bounds.clone() ?? new Box3().setFromArray(model!.position);
  if (pivot) bounds.translate(new Vector3(...pivot).multiplyScalar(-1 / 16));
  const hand = { ...prop };
  if (fit === 'choose' || fit === 'estimate') suggestProp(hand, bounds, unit, mesh?.grip, fit === 'choose');
  if (overrides?.scale !== undefined) {
    hand.offset = contactOffset(hand, overrides.scale);
    hand.scale = overrides.scale;
  }
  if (overrides?.offset) hand.offset = overrides.offset;
  if (overrides?.angle) hand.angle = overrides.angle;
  const object = new Object3D();
  fitProp(object, { ...hand, pivot, scale: unit * hand.scale });
  object.updateMatrix();
  const meshes = mesh?.surfaces ?? [model!];
  const size = bounds.getSize(new Vector3()).multiplyScalar(unit * hand.scale);
  const contact = palmContact(hand, mesh?.surfaces ?? [{ positions: model!.position, indices: model!.index }], object.matrix);
  const detail = {
    ...(contact ? { contact } : {}),
    hand: hand.hand,
    fit,
    gripMarker: !!mesh?.grip,
    metres: size.toArray().map((n) => +n.toFixed(4)),
    triangles: mesh?.triangles ?? model!.index.length / 3,
    warnings: [...(mesh?.warnings ?? []), ...(contact?.hint ? [contact.hint] : [])],
  };
  return { hand, detail, meshes, matrix: object.matrix };
}
type Prop = Awaited<ReturnType<typeof prepare>>;

/** The shared avatar is a rigid mesh per joint in bind space. Keep only
 * the sleeve triangles weighted to the arm, centred on the joint. */
function sleeve(body: CharacterMesh, bone: 'upperArmR' | 'upperArmL' | 'lowerArmR' | 'lowerArmL') {
  const id = BONES.indexOf(bone),
    joint = body.joints[bone];
  const index = body.index.filter((i) => body.bone[i] === id);
  const pivot = new Matrix4().makeTranslation(-joint[0], -joint[1], -joint[2]);
  return { mesh: { index, normal: body.normal, uv: body.uv, position: body.position, atlas: body.atlas }, pivot };
}

/** Apply the same YZ hinges as the first-person vertex shader. Authored
 * support and grip poses have no moving hinges. */
function fingers(body: CharacterMesh, pose: 'support' | 'stem' | 'tray' | undefined, open: number) {
  const palm = body.palm(pose);
  for (const { first, end, offset, bend, turn } of palm.motion) {
    const theta = (bend === 2 ? 0.69 : bend === 1 ? 1.04 : turn) * (1 - open);
    const s = Math.sin(theta),
      c = Math.cos(theta);
    for (const array of [palm.position, palm.normal]) {
      const py = array === palm.position ? offset[1] : 0,
        pz = array === palm.position ? offset[2] : 0;
      for (let i = first * 3; i < end * 3; i += 3) {
        const y = array[i + 1] - py,
          z = array[i + 2] - pz;
        array[i + 1] = c * y + s * z + py;
        array[i + 2] = c * z - s * y + pz;
      }
    }
  }
  return { ...palm, atlas: body.atlas };
}

function armParts(body: CharacterMesh, side: 'left' | 'right', prop?: Prop) {
  const left = side === 'left',
    code = left ? 'L' : 'R';
  const arm = sleeve(body, `upperArm${code}`),
    lower = sleeve(body, `lowerArm${code}`);
  const joints = body.joints;
  const shoulder = new Vector3(...joints[`upperArm${code}`]);
  const mid = new Vector3(...joints[`lowerArm${code}`]);
  const end = new Vector3(...joints[`hand${code}`]);
  return (gait: HandGait, scale: number, bob: number) => {
    const parts: HandPart[] = [];
    const wrist = left ? gait.left : gait.right;
    const root = new Object3D();
    root.position.copy(wrist.position);
    root.position.y += bob;
    const upper = new Object3D(),
      forearm = new Object3D(),
      fist = new Object3D();
    root.add(upper, forearm, fist);
    const h = { upper, forearm, fist, elbow: mid.clone().sub(shoulder), wrist: end.clone().sub(mid) };
    placePalm(h, wrist.rotation, wrist.elbow, scale, DEFAULT_REACH[left ? 1 : 0]);
    const mount = prop?.hand.mount;
    if (prop) {
      const anchor = new Object3D();
      root.add(anchor);
      if (mount === 'both') {
        const center = parcelCenter(new Vector3(), gait.right.position, gait.left.position, scale);
        center.y += bob;
        braceParcel(h, left ? -1 : 1, root, center, prop.hand.span, anchor);
      } else mountProp(anchor, h, left ? -1 : 1, mount, new Quaternion().setFromEuler(orient(prop.hand.angle)));
      if (prop.hand.hand === side) {
        anchor.updateWorldMatrix(true, false);
        const matrix = new Matrix4().multiplyMatrices(anchor.matrixWorld, prop.matrix);
        for (const mesh of prop.meshes) parts.push({ mesh, matrix, hand: side });
      }
    }
    if (left) fist.scale.x *= -1;
    root.updateMatrixWorld(true);
    parts.push(
      { matrix: upper.matrixWorld.multiply(arm.pivot), mesh: arm.mesh },
      { matrix: forearm.matrixWorld.multiply(lower.pivot), mesh: lower.mesh },
      {
        matrix: fist.matrixWorld,
        mesh: fingers(
          body,
          mount === 'handle' ? 'stem' : mount === 'both' ? 'tray' : mount === 'support' ? 'support' : undefined,
          wrist.open,
        ),
      },
    );
    return parts;
  };
}

export async function handSheet(job: HandJob) {
  const props: Prop[] = [];
  for (const entry of job.entries) props.push(await prepare(entry));
  const body = buildCharacter(job.look);
  const arms = (['right', 'left'] as const).map((side) =>
    armParts(
      body,
      side,
      props.find((p) => p.hand.hand === side || p.hand.mount === 'both'),
    ),
  );
  const poses: HandPose[] = job.pose === 'all' ? ['idle', 'run', 'jump'] : [job.pose ?? 'idle'];
  const aspect = job.portrait ? 9 / 16 : 16 / 9;
  const time = job.time ?? 0;
  const frames = poses.map((pose) => {
    const gait = new HandGait();
    const { scale, bob } = sampleHands(gait, pose, time, aspect);
    return arms.flatMap((arm) => arm(gait, scale, bob));
  });
  const result = handCanvas(frames, !!job.portrait, job.image);
  return {
    hands: props.map((p) => p.hand),
    assets: props.map((p) => p.detail),
    aspect: job.portrait ? '9:16' : '16:9',
    time,
    frames: poses.map((pose, i) => ({ pose, props: result.coverage[i] })),
    ...(result.image ? { image: result.image } : {}),
  };
}
