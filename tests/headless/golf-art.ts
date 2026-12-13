import { ok, equal } from 'node:assert/strict';
import { Object3D } from 'three';
import type { Client, MeshData } from '@platform/client';
import { course } from '../../src/games/golf/course';
import { CHUNK } from '../../src/games/golf/scale';
import { MSG } from '../../src/games/golf/protocol';
import { GolfState } from '../../src/games/golf/client/state';
import { flyoverKit } from '../../src/games/golf/client/flyover';
import { terrainKit } from '../../src/games/golf/client/terrain';

/** Replay the actual introduction with the synchronous tile builder. Simulate
 * the runtime restoring the player's camera before frame() and applying the
 * new flyover pose before late(). The player stays at the tee. */
export default function golfArt() {
  const state = new GolfState();
  const kits = [state.kit(), terrainKit(state), flyoverKit(state)];
  const scene = new Set<Object3D>();
  const listeners = new Map<string, (v: unknown) => void>();
  type Eye = { x: number; z: number };
  let taken: Eye | undefined;
  const camera = {
    position: { x: 0, z: 0 },
    fogEnd: 78,
    take({ position }: { position: Eye }) {
      taken = position;
    },
    release() {
      taken = undefined;
    },
  };
  const client = {
    on(id: string, fn: (v: unknown) => void) {
      listeners.set(id, fn);
    },
    camera,
    me: { id: 'p' },
    input: { isDown: () => false },
    scene: {
      mesh(data: MeshData) {
        ok(data.indices.length > 0 && data.positions.every(Number.isFinite));
        equal(data.pixels.length, data.width * data.height * 4);
        const node = new Object3D();
        return { node, dispose: () => scene.delete(node) };
      },
      add(node: Object3D) {
        scene.add(node);
      },
    },
  } as unknown as Client;
  const visible = (p: Eye) =>
    [...scene].some(
      (o) =>
        o.visible &&
        o.name.startsWith('golf_chunk_') &&
        p.x >= o.position.x &&
        p.x < o.position.x + CHUNK &&
        p.z >= o.position.z &&
        p.z < o.position.z + CHUNK,
    );
  for (const kit of kits) kit.setup?.(client);
  try {
    for (const hole of [0, 7, 17]) {
      const { tee, green } = course.holes[hole];
      const step = (dt: number) => {
        camera.position = tee;
        for (const kit of kits) kit.frame?.(client, dt);
        camera.position = taken ?? tee;
        for (const kit of kits) kit.late?.(client, dt);
      };
      listeners.get(MSG.round)!({ hole, strokes: 0, mode: 'walk' });
      step(0.05);
      ok(state.flyover);
      step(5.65);
      for (let i = 0; i < 8; i++) step(0.02);
      ok(visible(green.pin), 'green is visible at the end of the flight on hole ' + (hole + 1));
      ok(Math.hypot(camera.position.x - green.pin.x, camera.position.z - green.pin.z) < 20);
      step(0.25);
      for (let i = 0; i < 5; i++) step(0.016);
      ok(!state.flyover && visible(tee), 'tee is visible again on release');
    }
  } finally {
    for (const kit of kits) kit.dispose?.();
  }
  equal(scene.size, 0);
}
