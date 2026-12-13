import { WebGPURenderer, Scene, HemisphereLight, DirectionalLight, WebGPUCoordinateSystem } from 'three/webgpu';
import type { Group, Camera } from 'three';
import type { Light } from './stage';

/** Loaded only on a deliberate switch in Studio. The page can always return to WebGL. */
export async function studioGPU(lost: () => void) {
  if (!navigator.gpu) throw Error('WebGPU unavailable');
  const renderer = new WebGPURenderer({ alpha: true, antialias: true });
  renderer.onDeviceLost = lost;
  try {
    await renderer.init();
    if (renderer.coordinateSystem !== WebGPUCoordinateSystem) throw Error('WebGPU unavailable');
  } catch (err) {
    renderer.dispose();
    throw err;
  }
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const key = new DirectionalLight(0xfff1e0, 2.6),
    rim = new DirectionalLight(0xc7dcff, 1.6);
  rim.position.set(1, 2, -2);
  scene.add(new HemisphereLight(0xf2f7ff, 0x6b594d, 1.2), key, rim);
  return {
    draw(canvas: HTMLCanvasElement, group: Group, camera: Camera, light: Light, context = scene) {
      const { width, height } = canvas;
      if (width !== renderer.domElement.width || height !== renderer.domElement.height) renderer.setSize(width, height, false);
      key.position.set(light === 'cool' ? 2 : -2, light === 'dusk' ? 0.5 : 3, 2);
      key.color.setHex(light === 'cool' ? 0x9bccff : light === 'dusk' ? 0xffad62 : 0xfff2e0);
      context.add(group);
      renderer.shadowMap.enabled=context!==scene;
      try {
        renderer.render(context, camera);
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(renderer.domElement, 0, 0);
        return { triangles: renderer.info.render.triangles, draws: renderer.info.render.drawCalls };
      } finally {
        group.removeFromParent();
      }
    },
    close() {
      renderer.dispose();
    },
  };
}
