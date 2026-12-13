import type { Client, ClientKit, Node, ViewArm, ViewLayer, ViewModel } from '@platform/client';
import { Euler, MathUtils, Quat, Vec3 } from '@platform/client/math';
import { handOnProp } from './carry';

type Triple = [number, number, number];

export interface AttachmentOptions {
  hand?: 'left' | 'right';
  /** Wrist follows the sleeve, palm follows the hand. Grip a handle along +Y or support a base on an open palm. */
  mount?: 'wrist' | 'palm' | 'handle' | 'support';
  /** Local offsets in sixteenths of a block and turns in degrees. The prop retains its handedness. */
  offset?: Triple;
  rotation?: Triple;
  /** The point in the unscaled model to place at the offset, in texels. */
  pivot?: Triple;
  scale?: number;
  /** Keep a handle in this orientation relative to the wrist's parent, in degrees. */
  angle?: Triple;
  /** A conditional prop can remain loaded between uses. */
  show?: (client: Client) => boolean;
}

export const orient = ([x, y, z]: Triple) => new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), 'YXZ');

/** These two transforms are shared by the live view layer and the Studio fitting room. */
export function fitProp(prop: Node, opts: AttachmentOptions) {
  prop.rotation.copy(orient(opts.rotation ?? [0, 0, 0]));
  prop.position.set(...(opts.pivot ?? [0, 0, 0])).multiplyScalar(-(opts.scale ?? 1) / 16).applyQuaternion(prop.quaternion);
  if (opts.offset) {
    const [x, y, z] = opts.offset;
    prop.position.x += x / 16;
    prop.position.y += y / 16;
    prop.position.z += z / 16;
  }
  prop.scale.setScalar(opts.scale ?? 1);
}

export function placeAttachment(anchor: Node, arm: ViewArm, side: 1 | -1, mount: AttachmentOptions['mount'], angle: Quat) {
  const { fist, forearm } = arm;
  if (anchor.parent !== fist.parent) fist.parent!.add(anchor);
  anchor.visible = true;
  anchor.scale.copy(fist.scale);
  if (mount === 'handle' || mount === 'support') {
    handOnProp(arm, side, angle, anchor.position, mount === 'support');
    anchor.quaternion.copy(angle);
  } else {
    anchor.position.copy(fist.position);
    anchor.quaternion.copy(mount === 'palm' ? fist.quaternion : forearm.quaternion);
  }
}

// The last visible handle wins, so a temporary activity (e.g. fishing) can
// take over one hand without having to know the project's base accessories.
const handles = new WeakMap<ViewArm, Node>();

/**
 * Add after firstPerson.standard(). The anchor is a sibling of the wrist so
 * changing avatars never hands a game's prop to the arm material disposer.
 */
export class HandAttachment implements ClientKit {
  readonly name = 'handAttachment';
  visible = true;
  /** Current tilt of a handle. Can be animated without reloading the prop. */
  readonly angle: Quat;
  private anchor: Node | null = null;
  private prop: Node | null = null;
  private view?: ViewLayer;

  constructor(private model: ViewModel, private opts: AttachmentOptions = {}) {
    this.angle = new Quat().setFromEuler(orient(opts.angle ?? [0, 0, 0]));
  }

  setup(client: Client) {
    this.view = client.view;
    this.anchor = client.view.node();
    this.anchor.visible = false;
    this.load();
  }

  private load() {
    const prop = this.prop = this.view!.model(this.model);
    if (!prop) return;
    fitProp(prop, this.opts);
    this.anchor!.add(prop);
  }

  frame(client: Client) {
    const anchor = this.anchor!;
    const { hand, mount, show } = this.opts;
    const side = hand === 'left' ? -1 : 1;
    const arm = client.view.arms.humanoid?.[side === 1 ? 'R' : 'L'];
    anchor.visible = false;
    if (!this.visible || !arm?.fist.parent || !arm.fist.visible || (show && !show(client))) return;
    if ((mount === 'handle' || mount === 'support') && (!arm.freeHand || arm.occupied || client.view.held)) return;
    if (!this.prop) this.load();
    if (!this.prop) return;
    if (mount === 'handle' || mount === 'support') {
      const previous = handles.get(arm);
      if (previous) previous.visible = false;
      handles.set(arm, anchor);
    }
    placeAttachment(anchor, arm, side, mount, this.angle);
  }

  /** A local point in model texels as drawn in the view layer, for lines and effects. */
  point(x: number, y: number, z: number, out = new Vec3()): Vec3 | null {
    const prop = this.prop;
    if (!prop || !this.view?.visible) return null;
    for (let part: Node | null = prop; part; part = part.parent) {
      if (!part.visible) return null;
      if (part === this.view.root) {
        part.updateMatrixWorld(true);
        return out.set(x / 16, y / 16, z / 16).applyMatrix4(prop.matrixWorld);
      }
    }
    return null;
  }

  dispose() {
    if (this.prop) this.view?.free(this.prop);
    if (this.anchor) this.anchor.parent?.remove(this.anchor);
    this.prop = this.anchor = null;
    this.view = undefined;
  }
}

export function attachment(model: ViewModel, opts?: AttachmentOptions) {
  return new HandAttachment(model, opts);
}
