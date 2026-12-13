import type { Client, ClientKit, Node, ViewArm, ViewLayer, ViewModel } from '@platform/client';
import { handMotion } from '@platform/client';
import { Quat, Vec3 } from '@platform/client/math';

type Triple = [number, number, number];

export interface AttachmentOptions {
  hand?: 'left' | 'right';
  /** Wrist follows the sleeve, palm follows the hand. Grip a handle along +Y,
   * support a base on one open palm or carry one wide parcel on both. */
  mount?: 'wrist' | 'palm' | 'handle' | 'support' | 'both';
  /** Distance between contacts in metres for a two-handed load. */
  span?: number;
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

export const { orient, fitProp } = handMotion;

const center = new Vec3();

export function placeAttachment(anchor: Node, arm: ViewArm, side: 1 | -1, mount: AttachmentOptions['mount'], angle: Quat, other?: ViewArm, span?: number) {
  if (anchor.parent !== arm.fist.parent) arm.fist.parent!.add(anchor);
  anchor.visible = true;
  if (mount === 'both') {
    const primary = arm.fist.parent!, second = other?.fist.parent;
    if (!other || !second || primary.parent !== second.parent) {
      anchor.visible = false;
      return;
    }
    handMotion.parcelCenter(center, primary.position, second.position, arm.fist.scale.x);
    handMotion.braceParcel(arm, side, primary, center, span, anchor);
    handMotion.braceParcel(other, side === 1 ? -1 : 1, second, center, span);
    return;
  }
  handMotion.mountProp(anchor, arm, side, mount, angle);
  if (mount !== 'handle' && mount !== 'support') {
    const palm = mount === 'palm';
    const previous = accessories.get(anchor);
    if (previous?.arm !== arm || previous.palm !== palm) accessories.set(anchor, { arm, palm });
  }
}

// The last visible handle wins, so a temporary activity (e.g. fishing) can
// take over one hand without having to know the project's base accessories.
const handles = new WeakMap<ViewArm, Node>();
const pairs = new WeakSet<Node>();
const accessories = new WeakMap<Node, {arm: ViewArm; palm: boolean}>();

export function hasHandle(arm: ViewArm) {
  const handle = handles.get(arm);
  const parent = arm.fist.parent;
  return !!handle?.visible && !!parent && !!handle.parent && (handle.parent === parent || (pairs.has(handle) && handle.parent.parent === parent.parent));
}

/** Contact is resolved after the camera moves. Sibling attachments were
 * already placed during frame(), possibly by an earlier kit. */
export function followWrist(arm: ViewArm) {
  const {fist, forearm} = arm;
  if (!fist.parent) return;
  for (const node of fist.parent.children) {
    const attachment = accessories.get(node);
    if (attachment?.arm !== arm || !node.visible) continue;
    node.position.copy(fist.position);
    node.quaternion.copy(attachment.palm ? fist.quaternion : forearm.quaternion);
  }
}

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
    if (this.opts.mount === 'both') pairs.add(this.anchor);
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
    const other = mount === 'both' ? client.view.arms.humanoid?.[side === 1 ? 'L' : 'R'] : undefined;
    anchor.visible = false;
    if (!this.visible || !arm?.fist.parent || !arm.fist.visible || (show && !show(client))) return;
    const gripping = mount === 'handle' || mount === 'support' || mount === 'both';
    if (gripping && (!arm.freeHand || arm.occupied || client.view.held)) return;
    if (mount === 'both' && (!other?.freeHand || !other.fist.visible || !other.fist.parent?.visible ||
      !arm.fist.parent.visible || other.occupied || arm.fist.parent.parent !== other.fist.parent.parent)) return;
    if (!this.prop) this.load();
    if (!this.prop) return;
    if (gripping) {
      const previous = handles.get(arm);
      if (previous) previous.visible = false;
      handles.set(arm, anchor);
      if (other) {
        const previous = handles.get(other);
        if (previous) previous.visible = false;
        handles.set(other, anchor);
      }
    }
    placeAttachment(anchor, arm, side, mount, this.angle, other, this.opts.span);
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
