// Draw a group at the same instant with the full and compact skeletons.
// The geometry stays fixed, so every visible pixel should match.
import assert from 'node:assert/strict';

export async function verifyAvatars(page, lean) {
  const backend = lean ? 'webgl' : 'webgpu';
  await page.waitForFunction((wanted) => window.__game.renderer.backend === wanted, backend, { timeout: 10000 });
  const result = await page.evaluate(async (low) => {
    const { crowd } = await import('/tests/headless/_crowd.ts');
    const { camera, env, renderer, hooks } = window.__game;
    const group = crowd(4, low, true, renderer.uniforms);
    const at = camera.position.clone(),
      rotation = camera.quaternion.clone();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = renderer.frameCanvas.width;
    canvas.height = renderer.frameCanvas.height;
    const draw = () => {
      renderer.render(camera, env, hooks, 0);
      ctx.drawImage(renderer.frameCanvas, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    function delta(a, b) {
      let max = 0,
        channels = 0;
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (!d) continue;
        channels++;
        if (d > max) max = d;
      }
      return { max, channels };
    }
    try {
      // Use a clear patch of sky and keep the projection large enough to
      // catch any missing fingers or misindexed vertex from a distance switch.
      camera.position.set(0, 256 + 1.15, -4.2);
      camera.lookAt(0, 257, 0);
      camera.updateMatrixWorld();
      group.players.forEach((p, i) => Object.assign(p, { x: (i - 1.5) * 1.5, y: 256, z: 0, vx: 0, vz: -1.5, yaw: Math.PI }));
      const empty = draw();
      renderer.entityScene.add(group.scene);
      group.eye.copy(camera.position);
      group.frame();
      const close = draw();
      const full = group.skins.map((mesh) => mesh.skeleton);
      const near = group.stats;
      group.eye.z = low ? -19 : -32;
      group.frame();
      const far = group.stats;
      const compact = draw();
      const reduced = group.skins.map((mesh) => mesh.skeleton);
      group.skins.forEach((mesh, i) => (mesh.skeleton = full[i]));
      const reference = draw();
      group.skins.forEach((mesh, i) => (mesh.skeleton = reduced[i]));
      group.eye.copy(camera.position);
      group.frame();
      const back = draw();
      return {
        backend: renderer.backend,
        near: near.bones,
        far: far.bones,
        restored: group.stats.bones,
        coverage: [close, compact, back].map((p) => delta(empty, p).channels),
        changed: delta(close, compact).channels,
        difference: delta(reference, compact),
        total: close.length,
      };
    } finally {
      group.scene.removeFromParent();
      group.dispose();
      camera.position.copy(at);
      camera.quaternion.copy(rotation);
      camera.updateMatrixWorld();
    }
  }, lean);
  console.log(result);
  assert.equal(result.backend, backend);
  assert.equal(result.near, result.restored);
  assert(result.far < result.near / 2);
  assert(result.coverage.every((n) => n > result.total * 0.01) && result.changed > 1000, 'figures visible in both meshes');
  assert(result.difference.max <= 1 && result.difference.channels < result.total * 0.0001, 'compact skeleton changed the picture');
}
