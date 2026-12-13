// An editable GLB example. In a new folder run npm install three@0.186.0 and node orrery.mjs.
// Import Orrery.glb in Studio, or run node assets.mjs --id atlas --out atlas.json --animation orrery=Orbit Orrery.glb
import { writeFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// GLTFExporter normally reads the generated binary Blob in a browser.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const scene = new T.Scene();
const material = (color, metalness = 0.35, roughness = 0.45) => new T.MeshStandardMaterial({ color, metalness, roughness });
const lapis = material(0x0d4788);
const copper = material(0xcc6d40, 0.63, 0.25);
const gold = material(0xeab549, 0.62, 0.2);
const jade = material(0x14c0a8);
const ivory = material(0xfffae6);

function part(parent, name, geometry, surface, x, y, z) {
  const mesh = new T.Mesh(geometry, surface);
  mesh.name = name;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// One unit is a metre. Keep the base on the ground so the pivot is easy to place.
part(scene, 'sole', new T.CylinderGeometry(0.52, 0.6, 0.18, 12), lapis, 0, 0.09, 0);
part(scene, 'fillet', new T.CylinderGeometry(0.54, 0.54, 0.046, 12), gold, 0, 0.185, 0);
part(scene, 'plinth', new T.CylinderGeometry(0.2, 0.53, 0.21, 12), lapis, 0, 0.29, 0);
part(scene, 'collar', new T.CylinderGeometry(0.2, 0.2, 0.14, 12), gold, 0, 0.45, 0);
const ring = part(scene, 'outer', new T.TorusGeometry(0.72, 0.065, 8, 32), copper, 0, 1.2, 0);
ring.rotation.z = -0.18;
const inner = part(ring, 'inner', new T.TorusGeometry(0.58, 0.035, 8, 36), gold, 0, 0, 0);
inner.rotation.y = 0.9;
inner.rotation.x = 0.39;
part(inner, 'core', new T.IcosahedronGeometry(0.35, 0), jade, 0, 0, 0);
for (const sign of [-1, 1]) {
  const cone = part(inner, sign < 0 ? 'South' : 'North', new T.ConeGeometry(0.14, 0.27, 8), gold, 0, sign * 0.456, 0);
  cone.rotation.z = sign < 0 ? Math.PI : 0;
  part(ring, sign < 0 ? 'East' : 'West', new T.SphereGeometry(0.087, 12, 8), ivory, 0.72 * sign, 0, 0);
}

// Four quarter turns make a loop. The outer ring and plinth stay still.
const times = [0, 1, 2, 3, 4];
const rotations = times.flatMap((n) => new T.Quaternion().setFromEuler(new T.Euler(0.39, 0.9 + n * Math.PI * 0.5, 0)).toArray());
const track = new T.QuaternionKeyframeTrack('inner.quaternion', times, rotations);
const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [new T.AnimationClip('Orbit', 4, [track])] });
writeFileSync(process.argv[2] ?? 'Orrery.glb', new Uint8Array(glb), { flag: 'wx' });
