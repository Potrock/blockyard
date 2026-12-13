import * as THREE from 'three';
import { hiddenSlot } from '../character/hand-motion';
import type { FigureHandProp, FigureState } from '../api/client/figures';
import type { EntityGraphics } from '../render/entities';
import type { HumanoidRig } from './humanoid';

type Side = FigureHandProp['hand'];
type Slot = {
  def: FigureHandProp;
  socket: THREE.Object3D;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
};
export type Carried = Partial<Record<Side, Slot>>;
type Keys = Partial<Record<Side, string>>;
const hands = ['left', 'right'] as const;

/** A player's public accessory keys resolve only against artwork installed
 * by the current client kit. Geometry and textures are shared. Per-figure
 * materials follow the wearer's light, damage, near-camera and death fades. */
export class HandProps {
  private library = new Map<string, FigureHandProp>();
  private defaults = new Map<Side, FigureHandProp>();
  private pending = new Set<FigureHandProp['model']>();
  private showUntil = 48 * 48;
  private keepUntil = 56 * 56;
  constructor(private graphics: EntityGraphics) {}

  beginFrame(performanceMode = false) {
    if (this.pending.size) this.pending.clear();
    this.showUntil = performanceMode ? 24 * 24 : 48 * 48;
    this.keepUntil = performanceMode ? 28 * 28 : 56 * 56;
  }

  /** A client camera can move after the poses are computed. */
  visibility(slots: Carried, distanceSquared: number) {
    const visible = distanceSquared < this.showUntil;
    if (slots.left) slots.left.socket.visible = visible;
    if (slots.right) slots.right.socket.visible = visible;
  }

  get hasDefaults() {
    return this.defaults.size !== 0;
  }
  define(id: string | null, def: FigureHandProp) {
    if (id === null) {
      this.defaults.set(def.hand, def);
      return () => {
        if (this.defaults.get(def.hand) === def) this.defaults.delete(def.hand);
      };
    }
    this.library.set(id, def);
    return () => {
      if (this.library.get(id) === def) this.library.delete(id);
    };
  }
  private load(def: FigureHandProp, rig: HumanoidRig): Slot | undefined {
    const { model, transform } = def;
    // An asynchronous model cannot become ready during this synchronous pass.
    if (this.pending.has(model)) return;
    const look = this.graphics.itemLook({
      kind: 'misc',
      name: '',
      hold: { model: 'boxes' in model ? { parts: [], painted: model } : model },
    });
    if (!look) {
      this.pending.add(model);
      return;
    }
    const { geometry, albedo, emissive, surface } = look;
    const mesh = new THREE.Mesh(geometry, this.graphics.materialFor(albedo, emissive, surface, geometry.hasAttribute('color')));
    mesh.customDepthMaterial = this.graphics.gltf.shadow(albedo);
    mesh.scale.copy(transform.scale);
    mesh.position.copy(transform.position);
    mesh.quaternion.copy(transform.quaternion);
    const socket = rig.wrist(def.hand === 'left' ? 'L' : 'R');
    socket.add(mesh);
    return { def, socket, mesh };
  }
  private release(slot: Slot) {
    slot.socket.removeFromParent();
    slot.mesh.material.dispose();
  }
  drop(props: Carried) {
    for (const side of hands) if (props[side]) this.release(props[side]!);
  }
  sync(
    held: Carried | undefined,
    keys: Keys | undefined,
    rig: HumanoidRig,
    anim: FigureState,
    uniforms: Record<string, THREE.IUniform>,
    defaults = false,
    distanceSquared = 0,
  ) {
    // Never build distant props just to hide them. Keep an existing mount
    // for a small margin so walking along the boundary doesn't churn materials.
    const visible = distanceSquared < this.showUntil;
    if (!visible && !held) return;
    if (!visible && held && distanceSquared >= this.keepUntil) {
      this.drop(held);
      anim.carried = undefined;
      return;
    }
    const poses = anim.carried ?? {};
    const slots = held ?? {};
    const left = keys?.left ? this.library.get(keys.left) : defaults ? this.defaults.get('left') : undefined;
    const right = keys?.right ? this.library.get(keys.right) : defaults ? this.defaults.get('right') : undefined;
    const hidden = hiddenSlot(
      left?.hand === 'left' ? left.pose : undefined,
      right?.hand === 'right' ? right.pose : undefined,
      !!keys?.left,
      !!keys?.right,
    );
    for (const side of hands) {
      const def = side === hidden ? undefined : side === 'left' ? left : right;
      let slot = slots[side];
      if (slot && slot.def !== def) {
        this.release(slot);
        delete slots[side];
        delete poses[side];
        slot = undefined;
      }
      if (!slot && visible && def?.hand === side) slot = slots[side] = this.load(def, rig);
      const turn = side === 'left' ? 'leftTurn' : 'rightTurn';
      if (slot?.def.turn) poses[turn] = slot.def.turn;
      else if (poses[turn] !== undefined) delete poses[turn];
      if (!slot) continue;
      poses[side] = slot.def.pose;
      const u = slot.mesh.material.uniforms;
      u.uProbe.value.copy(uniforms.uProbe.value);
      u.uTint.value.copy(uniforms.uTint.value);
      u.uOpacity.value = uniforms.uOpacity.value;
    }
    const span = slots.left?.def.span ?? slots.right?.def.span;
    if (span !== undefined) poses.span = span;
    else if (poses.span !== undefined) delete poses.span;
    anim.carried = slots.left || slots.right ? poses : undefined;
    return anim.carried ? slots : undefined;
  }
}
