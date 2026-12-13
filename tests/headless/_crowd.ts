import * as THREE from 'three';
import type { Client, ViewModel } from '../../src/platform/api/client';
import type { Content } from '../../src/platform/content';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { characterUrl } from '../../src/platform/character/look';
import { characterModel } from '../../src/platform/client/character';
import { EntityView, type FigureFrame } from '../../src/platform/client/entities';
import { humanoid } from '../../src/platform/client-kits/figures';
import type { VoxelWorld } from '@engine/voxel_engine.js';

/** Real character geometry, skinning and frame hooks without a GPU or a network. */
export function crowd(count: number, performanceMode: boolean, hands = true, shared = {} as SharedUniforms) {
  const graphics = new EntityGraphics(shared);
  const url = characterUrl({ top: 'aloha', hair: 'pomp', gloves: 'fingerless' });
  graphics.gltf.adopt(url, characterModel(url)!);
  const model = { rig: 'gltf', parts: [], atlas: 'builtin', scale: 1, gltf: { url, rig: 'humanoid' } };
  const scene = new THREE.Scene(),
    eye = new THREE.Vector3();
  const world = { light_probe: () => [12, 15] } as unknown as VoxelWorld;
  const content = { entities: new Map([['guest', { model, hitbox: { height: 1.8 }, speed: 3.2 }]]) } as unknown as Content;
  const view = new EntityView(graphics, scene, world, content, eye);
  const client = { figures: view.figures, camera: { position: eye } } as unknown as Client;
  const kit = humanoid();
  const art: ViewModel = { boxes: [{ from: [-1, 0, -1], to: [1, 2, 1], color: '#eb825a' }] };
  const define = (hand: 'left' | 'right', id: string | null = null, turn?: THREE.Quaternion) =>
    view.figures.handProp(id, { hand, model: art, pose: id ? 'palm' : 'support', transform: new THREE.Object3D(), turn });
  if (hands) {
    define('left');
    define('right');
  }
  let reads = 0,
    materials = 0,
    disposed = 0;
  const load = graphics.itemLook.bind(graphics);
  graphics.itemLook = (...args) => {
    reads++;
    return load(...args);
  };
  const material = graphics.materialFor.bind(graphics);
  graphics.materialFor = (...args) => {
    const m = material(...args);
    materials++;
    m.addEventListener('dispose', () => disposed++);
    return m;
  };
  const players: FigureFrame[] = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    player: 'p' + i,
    type: 'guest',
    x: (Math.floor(i / 8) % 6) - 2.5,
    y: 0,
    z: 4 + (i % 8) * 8,
    vx: 0.8,
    vz: -2.5,
    yaw: 0,
    look: null,
    attacks: 0,
    raised: false,
    casting: false,
    glow: null,
    hurt: 0,
    dying: -1,
  }));
  let t = 0;
  const stages = [0, 0, 0, 0, 0];
  const skins: THREE.SkinnedMesh[] = [];
  const mark = (i: number, at: number) => {
    const now = performance.now();
    stages[i] += now - at;
    return now;
  };
  return {
    view,
    scene,
    skins,
    eye,
    players,
    define,
    stages,
    get stats() {
      const bones = skins.reduce((sum, mesh) => sum + mesh.skeleton.bones.length, 0);
      return { reads, materials, disposed, attached: materials - disposed, bones };
    },
    frame(dt = 1 / 60, still = false) {
      t += dt;
      let at = performance.now();
      view.sync(players, [], dt, true, t, still, performanceMode);
      at = mark(0, at);
      kit.frame!(client, dt);
      at = mark(1, at);
      view.finish();
      at = mark(2, at);
      scene.updateMatrixWorld();
      at = mark(3, at);
      if (skins.length !== players.length) {
        skins.length = 0;
        scene.traverse((o) => {
          if (o instanceof THREE.SkinnedMesh) skins.push(o);
        });
      }
      for (const mesh of skins) mesh.skeleton.update();
      mark(4, at);
    },
    dispose() {
      view.clear();
      graphics.dispose();
    },
  };
}
