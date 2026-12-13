import * as THREE from 'three';
import { paintColor, type Design, type XYZ } from './design';
import { coordinates, footprint, owner, type Brush } from './sculpt';

export type Pencil = Brush | 'sample';

/** Greedy faces span several voxels. Give the sculpt view a lattice without
 * splitting the mesh or drawing a grid for every single cell. Values use the
 * original unposed part coordinates, even with fractional joint pivots. */
export function gridUV(mesh: THREE.BufferGeometry, design: Design, index: number) {
  if (mesh.hasAttribute('uv')) return;
  const p = mesh.getAttribute('position');
  const n = mesh.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = design.parts[index].pivot;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * design.unit + a,
      y = p.getY(i) * design.unit + b,
      z = p.getZ(i) * design.unit + c;
    uv[i * 2] = Math.round(n.getX(i) ? z : x);
    uv[i * 2 + 1] = Math.round(n.getY(i) ? z : y);
  }
  mesh.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function gridMaterial(base: THREE.MeshStandardMaterial) {
  const material = base.clone();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 vCells;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vCells=uv;
    `,
      );
    shader.fragmentShader =
      'varying vec2 vCells;\n' +
      shader.fragmentShader.replace(
        '#include <colorspace_fragment>',
        `
      #include <colorspace_fragment>
      vec2 stepSize=max(fwidth(vCells),vec2(0.00001));
      vec2 edge=abs(fract(vCells-0.5)-0.5)/stepSize;
      vec2 lines=(1.0-smoothstep(vec2(0.15),vec2(0.95),edge))*(1.0-smoothstep(vec2(0.07),vec2(0.18),stepSize));
      vec3 ink=mix(vec3(0.92,0.96,1.0),vec3(0.05,0.08,0.16),smoothstep(0.25,0.52,dot(gl_FragColor.rgb,vec3(0.2126,0.7152,0.0722))));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,ink,0.24*max(lines.x,lines.y));
    `,
      );
  };
  return material;
}
export interface Face {
  part: number;
  box: number;
  mesh: THREE.Mesh;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export function pickFace(design: Design, meshes: THREE.Mesh[], ray: THREE.Raycaster): Face | undefined {
  const hit = ray.intersectObjects(meshes, false)[0];
  if (!hit?.face) return;
  const part = meshes.findIndex((m) => m === hit.object);
  if (part < 0) return;
  const mesh = meshes[part];
  const point = mesh.worldToLocal(hit.point.clone());
  const normal = hit.face.normal;
  // A greedy quad can cover several boxes of the same colour. Identify
  // the last box that actually painted the voxel behind the face.
  const box = owner(design.parts[part].boxes, voxel(design, part, point, normal, false));
  if (box >= 0) return { part, box, mesh, point, normal };
}

function voxel(design: Design, part: number, p: THREE.Vector3, normal: THREE.Vector3, add: boolean): XYZ {
  const [x, y, z] = design.parts[part].pivot;
  const v = new THREE.Vector3(x, y, z)
    .addScaledVector(p, design.unit)
    .addScaledVector(normal, add ? 0.0001 : -0.0001)
    .floor();
  return [v.x, v.y, v.z];
}

interface Stroke {
  id: number;
  face: Face;
  inverse: THREE.Matrix4;
  plane: THREE.Plane;
  start: XYZ;
  previous: XYZ;
  cells: Set<number>;
  error?: string;
}

/** Intersect the initial face's local plane throughout a stroke. Moving over
 * another joint or a concavity never jumps to a different depth or limb. */
export class SculptPreview {
  private geometry = new THREE.BoxGeometry(1.014, 1.014, 1.014);
  private material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.69, depthWrite: false, toneMapped: false });
  private ghost?: THREE.InstancedMesh;
  private stroke?: Stroke;
  private hint = '';
  constructor(
    private invalidate: () => void,
    private status: (message?: string) => void,
  ) {}

  get pointer() {
    return this.stroke?.id;
  }
  private show(design: Design, face: Face, pencil: Pencil, point: XYZ, cells: Set<number>) {
    if (!this.ghost || this.ghost.instanceMatrix.count < cells.size) {
      this.ghost?.removeFromParent();
      this.ghost?.dispose();
      const m = (this.ghost = new THREE.InstancedMesh(this.geometry, this.material, 2 ** Math.ceil(Math.log2(Math.max(32, cells.size)))));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = 26;
    }
    const m = this.ghost;
    if (m.parent !== face.mesh) face.mesh.add(m);
    const part = design.parts[face.part];
    const color = pencil === 'sample' ? 0xffffff : pencil.tool === 'erase' ? 0xff384b : paintColor(design.finish, pencil.paint!);
    this.material.color.setHex(color);
    m.scale.setScalar(1 / design.unit);
    m.position.set(...part.pivot).multiplyScalar(-1 / design.unit);
    const t = new THREE.Matrix4();
    m.count = 0;
    for (const key of cells) {
      const [x, y, z] = coordinates(key);
      // Don't preview carving air, or filling an already occupied cell.
      if (pencil !== 'sample' && (pencil.tool === 'add') === owner(part.boxes, [x, y, z]) >= 0) continue;
      m.setMatrixAt(m.count++, t.makeTranslation(x + 0.5, y + 0.5, z + 0.5));
    }
    m.instanceMatrix.needsUpdate = true;
    const msg =
      part.id +
      '  ·  ' +
      point.join(', ') +
      '  ·  ' +
      (pencil === 'sample' ? part.boxes[face.box][6] : m.count + (m.count === 1 ? ' cell' : ' cells'));
    this.message(msg);
    this.invalidate();
  }

  private message(text: string) {
    if (this.hint !== text) this.status(text || undefined);
    this.hint = text;
  }

  private fail(error: unknown) {
    const text = error instanceof Error ? error.message : 'Move the brush inside the grid.';
    if (this.stroke) this.stroke.error = text;
    this.ghost?.removeFromParent();
    this.message(text);
    this.invalidate();
  }

  start(design: Design, face: Face, pencil: Pencil, id?: number) {
    const start = voxel(design, face.part, face.point, face.normal, pencil !== 'sample' && pencil.tool === 'add');
    const cells = new Set<number>();
    if (id !== undefined)
      this.stroke = {
        id,
        face,
        cells,
        start,
        previous: start,
        inverse: face.mesh.matrixWorld.clone().invert(),
        plane: new THREE.Plane().setFromNormalAndCoplanarPoint(face.normal, face.point),
      };
    try {
      footprint(pencil === 'sample' ? { tool: 'erase' } : pencil, start, start, cells);
      this.show(design, face, pencil, start, cells);
    } catch (e) {
      this.fail(e);
    }
  }

  extend(design: Design, brush: Brush, ray: THREE.Ray) {
    const s = this.stroke;
    if (!s || s.error) return;
    const p = ray.applyMatrix4(s.inverse).intersectPlane(s.plane, new THREE.Vector3());
    if (!p) return;
    const point = voxel(design, s.face.part, p, s.face.normal, brush.tool === 'add');
    if (s.previous.every((v, i) => v === point[i])) return;
    try {
      if (!brush.shape || brush.shape === 'line') footprint(brush, s.previous, point, s.cells);
      else s.cells = footprint(brush, s.start, point);
      s.previous = point;
      this.show(design, s.face, brush, point, s.cells);
    } catch (e) {
      this.fail(e);
    }
  }

  clear() {
    const stroke = this.stroke;
    this.stroke = undefined;
    this.message('');
    if (this.ghost?.parent) {
      this.ghost.removeFromParent();
      this.invalidate();
    }
    return stroke;
  }

  dispose() {
    this.ghost?.removeFromParent();
    this.ghost?.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
