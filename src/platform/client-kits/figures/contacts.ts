import type { ClientScene, Figure } from '@platform/client';
import { Vec3 } from '@platform/client/math';

const point = new Vec3();
const ankles = ['footL', 'footR'] as const;

/** Anchor a figure on a known, flat surface. Call after posing the legs.
 * The broad shadow softens with height. Only grounded feet get a tight contact. */
export function groundContact(scene: ClientScene, figure: Figure, surface: number) {
  const { root, rig } = figure;
  const scale = Math.abs(root.scale.x);
  if (scale < 0.01 || !root.visible) return;
  const h = Math.max(0, (root.position.y - surface) / scale);
  if (h > 4 || root.position.y < surface - 0.65 * scale) return;
  point.copy(root.position).setY(surface);
  scene.contactShadow(point, scale * (0.73 + h * 0.12), (0.48 - h * 0.12) / (1 + h * 0.65));
  if (!rig || h > 0.6) return;
  for (const name of ankles) {
    rig.joints[name].getWorldPosition(point);
    const rise = Math.max(0, (point.y - surface) / scale - rig.straight[name].y);
    if (rise >= 0.4) continue;
    scene.contactShadow(point.setY(surface), scale * (0.34 + rise * 0.22), 0.65 * (1 - rise / 0.4));
  }
}
