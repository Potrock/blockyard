import { Blueprint, type BlockRef, type Vec3 } from '@platform';
import { station } from './flight';

/*
 * The airship, in its own space: the origin is the middle of the main deck's top, the bow points
 * toward -z and +y is up. Players stand on the main deck at y = 0.
 *
 *   hull       31 long (bow at z = -17, stern at z = 13), 11 wide, planked, with a keel
 *   main deck  railed, with a gap amidships on each side (the gangways, z = -1..1)
 *   cabin      the stern (z >= 8): door in its front wall, windows, a roof deck at y = 4
 *              reached by three steps up its front on the port side
 *   helm       the wheel on the roof deck, the helmsman standing behind it
 *   envelope   a striped gas bag above, held up by four struts from the deck
 */

/** Where the helmsman stands (behind the wheel on the roof deck), and where the crew comes aboard. */
export const HELM: Vec3 = station;
export const WHEEL: Vec3 = { x: 0.5, y: 5.3, z: 11.5 };
export const DECK_SPAWN: Vec3 = { x: 0.5, y: 0, z: 2.5 };
/** Where the propeller spins, behind the stern. */
export const PROPELLER: Vec3 = { x: 0.5, y: -1.5, z: 14.6 };

/** A tiny fallback while the local wheel is being sculpted. The wheel's
 * pivot is just above the steering post and turns separately from the deck. */
export function helmWheel(): Blueprint {
  const bp = new Blueprint({ x: -1, y: -1, z: 0 }, { x: 3, y: 3, z: 1 });
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) if (!x || !y) bp.set(x, y, 0, x || y ? 'spruce_planks' : 'yellow_concrete');
  return bp;
}

const BOW = -17;
const STERN = 13;
const CABIN = 8;

/** Half the hull's width at `z`: full amidships, a pointed bow, a narrower stern. */
function half(z: number): number {
  if (z < -10) return Math.round(5 * Math.sqrt(Math.max(0, (z - BOW) / 7)));
  if (z > 9) return Math.round(5 - (z - 9) * 0.5);
  return 5;
}

const inside = (x: number, z: number) => z >= BOW && z <= STERN && Math.abs(x) <= half(z);
const edge = (x: number, z: number) => inside(x, z) && (!inside(x - 1, z) || !inside(x + 1, z) || !inside(x, z - 1) || !inside(x, z + 1));

/** The envelope: an ellipsoid above the deck. */
const BAG = { y: 16, z: -2, rx: 6.5, ry: 5, rz: 15 };
const brass = 'yellow_concrete';
const navy = 'blue_concrete';
const ivory = 'white_concrete';

/** Contrasting cuffs, a saffron belly stripe and a compass rose on either broadside. */
function fabric(y: number, z: number) {
  const dx = Math.abs(z - BAG.z);
  const dy = y - BAG.y;
  if (dx <= 4 && Math.abs(dy) <= 3) {
    if (dx + Math.abs(dy) <= 1) return 'glowstone';
    if (dx === 0 || dy === 0 || dx + Math.abs(dy) === 2) return brass;
    if (dx + Math.abs(dy) <= 4) return ivory;
  }
  if (dx >= 13) return navy;
  if (dx === 12 || dx === 7 || dy === -3) return brass;
  if (dx === 8 || dx === 9 || dy === 4) return ivory;
  if (dy <= -4) return 'gray_concrete';
  return dy < 0 ? 'red_concrete' : 'orange_concrete';
}

const inBag = (x: number, y: number, z: number) =>
  ((x - 0.5) / BAG.rx) ** 2 + ((y + 0.5 - BAG.y) / BAG.ry) ** 2 + ((z + 0.5 - BAG.z) / BAG.rz) ** 2 <= 1;

export function airship(): Blueprint {
  const bp = new Blueprint({ x: -10, y: -6, z: BOW - 1 }, { x: 22, y: 32, z: STERN - BOW + 3 });
  const set = (x: number, y: number, z: number, b: BlockRef) => bp.set(x, y, z, b);

  for (let z = BOW; z <= STERN; z++)
    for (let x = -5; x <= 5; x++) {
      if (!inside(x, z)) continue;
      // Main deck, edged with the hull's planking.
      set(x, -1, z, edge(x, z) ? brass : Math.abs(x) <= 1 ? 'birch_planks' : 'oak_planks');
      // The hull narrows below, down to the keel.
      for (let d = 1; d <= 3; d++) {
        const w = half(z) - d;
        if (Math.abs(x) <= w) {
          const port = d === 1 && Math.abs(x) === w && (z + 16) % 4 === 0;
          set(x, -1 - d, z, port ? 'glowstone' : d === 2 ? 'cyan_concrete' : 'spruce_planks');
        }
      }
      // Rail round the deck, open amidships for the gangways.
      if (edge(x, z) && !(Math.abs(z) <= 1 && Math.abs(x) === 5)) set(x, 0, z, 'cyan_concrete');
    }
  for (let z = BOW + 3; z <= STERN - 2; z++) set(0, -5, z, 'spruce_log');
  // Lanterns on the rail at the corners of the main deck, and at the bow.
  for (const [x, z] of [
    [-5, -8],
    [5, -8],
    [-5, 6],
    [5, 6],
  ])
    set(x, 0, z, 'sea_lantern');
  set(0, 0, BOW, 'sea_lantern');

  // The cabin: walls three high round the stern, a roof deck on top.
  for (let z = CABIN; z <= STERN; z++)
    for (let x = -5; x <= 5; x++) {
      if (!inside(x, z)) continue;
      const wall = edge(x, z) || z === CABIN;
      for (let y = 0; y <= 2; y++) {
        if (!wall) continue;
        const door = z === CABIN && x === 0 && y <= 1;
        const window = y === 1 && !door && (z === CABIN ? Math.abs(x) === 3 : z % 2 === 1);
        if (door) set(x, y, z, 'air');
        else set(x, y, z, window ? 'glass' : y === 2 ? ivory : y === 1 ? 'spruce_log' : 'cyan_concrete');
      }
      set(x, 3, z, edge(x, z) || z === CABIN ? 'orange_concrete' : 'oak_planks');
      // The roof deck's rail, open along the front (the steps come up there).
      if (edge(x, z) && z > CABIN) set(x, 4, z, 'spruce_planks');
    }
  // Inside: a lantern, a table, a bookshelf.
  set(0, 2, STERN - 2, 'glowstone');
  set(-2, 0, STERN - 2, 'bookshelf');
  set(2, 0, 11, 'spruce_log');
  // Steps up the cabin's front on the port side: one block, two, three, then the roof.
  set(-2, 0, CABIN - 1, 'spruce_planks');
  for (let y = 0; y <= 1; y++) set(-3, y, CABIN - 1, 'spruce_planks');
  for (let y = 0; y <= 2; y++) set(-4, y, CABIN - 1, 'spruce_planks');
  // The wheel: a waist-high post (the helmsman looks out over it), spokes either side.
  set(0, 4, 11, 'spruce_log');
  set(-1, 4, 11, 'birch_planks');
  set(1, 4, 11, 'birch_planks');

  // Struts from the deck up to the envelope.
  for (const [x, z] of [
    [-4, -9],
    [4, -9],
    [-4, 4],
    [4, 4],
  ]) {
    for (let y = 0; y < 13; y++)
      if (!inBag(x, y, z)) {
        const band = y === 0 || y === 4 || y === 10;
        set(x, y, z, band ? brass : y === 9 ? 'glowstone' : 'spruce_log');
      }
    // Cross-bracing above head height, finished with a hanging lamp.
    for (let i = 1; i <= 3; i++) {
      const v = x - Math.sign(x) * i;
      set(v, 8 + i, z, 'spruce_planks');
      set(v, 9 + i, z, 'oak_planks');
    }
    set(0, 11, z, 'spruce_log');
    set(0, 10, z, 'glowstone');
  }

  // The canvas is one cell thick, with fins at the tail.
  for (let y = BAG.y - BAG.ry - 1; y <= BAG.y + BAG.ry + 1; y++)
    for (let z = BAG.z - BAG.rz - 1; z <= BAG.z + BAG.rz + 1; z++)
      for (let x = -7; x <= 8; x++) {
        if (!inBag(x, y, z)) continue;
        if (
          inBag(x - 1, y, z) &&
          inBag(x + 1, y, z) &&
          inBag(x, y - 1, z) &&
          inBag(x, y + 1, z) &&
          inBag(x, y, z - 1) &&
          inBag(x, y, z + 1)
        )
          continue;
        set(x, y, z, fabric(y, z));
      }
  // Fins on the tail: out from the envelope's sides and up from its top, over its last few blocks.
  for (let z = BAG.z + BAG.rz - 7; z <= BAG.z + BAG.rz - 1; z++) {
    const k = 1 - ((z + 0.5 - BAG.z) / BAG.rz) ** 2;
    if (k <= 0) continue;
    const side = Math.floor(BAG.rx * Math.sqrt(k));
    const top = Math.floor(BAG.y + BAG.ry * Math.sqrt(k));
    const reach = Math.min(3, BAG.z + BAG.rz - z);
    for (let d = 0; d <= reach; d++) {
      const fin = d === reach ? brass : d === reach - 1 ? ivory : 'cyan_concrete';
      set(-side - d, BAG.y, z, fin);
      set(1 + side + d, BAG.y, z, fin);
      set(0, top + d, z, fin);
      set(1, top + d, z, fin);
    }
  }
  return bp;
}

/** The propeller: four spruce blades round a hub, facing along z. */
export function propeller(): Blueprint {
  const bp = new Blueprint({ x: -3, y: -3, z: 0 }, { x: 7, y: 7, z: 1 });
  bp.set(0, 0, 0, 'glowstone');
  for (let d = 1; d <= 3; d++) {
    const blade = d === 3 ? brass : 'spruce_planks';
    bp.set(d, 0, 0, blade);
    bp.set(-d, 0, 0, blade);
    bp.set(0, d, 0, blade);
    bp.set(0, -d, 0, blade);
  }
  return bp;
}
