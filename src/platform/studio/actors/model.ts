import * as THREE from 'three';
import type { PackModel } from '../../api/asset-pack';
import { decodeGlb } from '../../api/pack-glb';
import { actorBody } from '../../api/actors';
import type { ActorSession } from './session';
import { parseModel, Stage, type Light } from '../stage';

/** Use the same clip and scene loader as the model's pack. The box is
 * centred over the actor's feet, not the centre of the visible mesh. */
export async function modelPortrait(file: PackModel) {
  const { scene, animations } = await parseModel(decodeGlb(file.glb).buffer);
  const bounds = new THREE.Box3().setFromObject(scene);
  const group = new THREE.Group().add(scene);
  const stage = new Stage(group, animations);
  const box = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry()),
    new THREE.LineBasicMaterial({ color: 0x86fadb, depthTest: false, depthWrite: false, transparent: true, opacity: 0.86 }),
  );
  box.renderOrder = 30;
  group.add(box);
  let clip = -2;
  const extent = (x: number) => Math.round(100 * x) / 100;
  const width = 2 * Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x), Math.abs(bounds.min.z), Math.abs(bounds.max.z));
  const height = bounds.max.y;
  return {
    fit: { width: extent(Math.min(2, Math.max(0.2, width))), height: extent(Math.min(4, Math.max(0.2, height))) },
    draw(c: HTMLCanvasElement, s: ActorSession, pose: string, yaw: number, light: Light, time: number, close: boolean, body: boolean) {
      const index = animations.findIndex((a) => a.name === pose);
      if (clip !== index) {
        clip = index;
        stage.play(index);
      }
      const { width, height } = actorBody(s.settings);
      box.scale.set(width, height, width);
      box.position.y = height / 2;
      box.visible = body;
      if (stage.duration) stage.seek(time % stage.duration);
      return stage.draw(c, yaw, 0.18, close ? 1.65 : 1.08, light, 0);
    },
    dispose: () => stage.dispose(),
  };
}
