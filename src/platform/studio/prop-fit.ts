import { Box3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { PALM_SPAN } from '../character/prop';
import { orient } from '../character/hand-motion';
import type { HandProp } from '../api/hand-prop';

// Normalise signed zero here, so the editor and a JSON round trip agree.
const round = (n: number) => (Math.round(n * 1000) + 0) / 1000;

/** Scale around the selected point of contact, even when the source origin
 * is at the model's centre or a long way from the hand. */
export function contactOffset(start: Pick<HandProp, 'scale' | 'offset'>, scale: number): HandProp['offset'] {
  return start.offset.map((n) => round(MathUtils.clamp((n * scale) / start.scale, -128, 128))) as HandProp['offset'];
}

export function fitSpan(width: number) {
  return round(MathUtils.clamp(width, PALM_SPAN.min, PALM_SPAN.max));
}

/** Studio's Fit to hand and MCP's preview use the same unscaled, pivot-relative
 * bounds. A GLB marker stays in model space. Only the supplied placement changes. */
export function suggestProp(hand: HandProp, base: Box3, unit: number, marker?: Vector3, chooseMount = false) {
  const q = new Quaternion().setFromEuler(orient(hand.rotation));
  const bounds = base.clone().applyMatrix4(new Matrix4().makeRotationFromQuaternion(q));
  const extent = bounds.getSize(new Vector3()).multiplyScalar(unit);
  const tall = extent.y >= 2.2 * Math.max(extent.x, extent.z);
  if (chooseMount) {
    hand.mount = tall || marker ? 'handle' : 'support';
    if (hand.mount === 'support') hand.angle = [0, 0, 0];
  }
  const handle = hand.mount === 'handle';
  const size = handle ? (tall ? 0.54 : 0.28) : hand.mount === 'support' ? 0.285 : 0.14;
  // Fill the space across both palms while keeping the top below the
  // reticle. A long tray may need turning so its widest edge faces us.
  const factor =
    hand.mount === 'both'
      ? 1 / Math.max(0.00001, extent.x / 0.47, extent.y / 0.305, extent.z / 0.41)
      : size / Math.max(0.00001, extent.x, extent.y, extent.z);
  hand.scale = Math.min(100, Math.max(0.001, round(factor)));
  if (hand.mount === 'both') hand.span = fitSpan(extent.x * hand.scale * 0.75);
  else delete hand.span;
  const grip = marker && handle ? marker.clone().applyQuaternion(q) : bounds.getCenter(new Vector3()).multiplyScalar(unit);
  if (hand.mount === 'support' || hand.mount === 'both') grip.y = bounds.min.y * unit;
  else if (!marker && handle && tall) grip.y -= 0.22 * extent.y;
  grip.multiplyScalar(-16 * hand.scale);
  hand.offset = grip.toArray().map((n) => round(MathUtils.clamp(n, -128, 128))) as HandProp['offset'];
}
