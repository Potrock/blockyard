import * as THREE from 'three';

type Source = THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
const axes = ['iAxisX', 'iAxisY', 'iAxisZ'] as const;
const threshold = 3;

function instanced(source: THREE.RawShaderMaterial) {
  // Reuse the actual textures and frame uniforms. Material.clone would make
  // separate copies whose lighting and shadow values no longer advance.
  return new THREE.RawShaderMaterial({
    glslVersion: source.glslVersion,
    vertexShader: source.vertexShader,
    fragmentShader: source.fragmentShader,
    side: source.side,
    colorWrite: source.colorWrite,
    uniforms: source.uniforms,
    defines: { ...source.defines, SCENERY_INSTANCES: 1 },
  });
}

/** All members share one procedural surface. Three affine columns preserve
 * rotations and translations without a second copy of the original vertices. */
class Batch {
  private rows: THREE.InstancedBufferAttribute[] = [];
  private readonly node: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly geometry: THREE.BufferGeometry;
  constructor(source: Source, scene: THREE.Scene) {
    this.geometry = source.geometry;
    const m = (this.node = new THREE.Mesh(new THREE.InstancedBufferGeometry(), instanced(source.material)));
    if (source.customDepthMaterial) m.customDepthMaterial = instanced(source.customDepthMaterial as THREE.RawShaderMaterial);
    m.name = 'scenery copies';
    m.matrixAutoUpdate = false;
    // Each instance has already passed the view frustum test.
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
  }
  private release() {
    const g = this.node.geometry;
    // WebGL deletes every attribute of a disposed geometry. Vertex and index
    // storage still belongs to the unbatched model, including during resize.
    g.setIndex(null);
    for (const key of Object.keys(this.geometry.attributes)) g.deleteAttribute(key);
    g.dispose();
  }
  update(copies: Source[]) {
    const m = this.node;
    if (!this.rows.length || copies.length > this.rows[0].count) {
      this.release();
      const g = (m.geometry = new THREE.InstancedBufferGeometry());
      const capacity = Math.max(8, THREE.MathUtils.ceilPowerOfTwo(copies.length));
      for (const [key, attr] of Object.entries(this.geometry.attributes)) g.setAttribute(key, attr);
      g.setIndex(this.geometry.index);
      this.rows = axes.map((key) => {
        const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        attr.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(key, attr);
        return attr;
      });
    }
    for (let a = 0; a < 3; a++) {
      const attr = this.rows[a],
        data = attr.array;
      let dirty = false;
      for (let i = 0; i < copies.length; i++) {
        const mat = copies[i].matrix.elements;
        const offset = i * 4;
        const x = Math.fround(mat[4 * a]),
          y = Math.fround(mat[4 * a + 1]),
          z = Math.fround(mat[4 * a + 2]),
          d = Math.fround(mat[12 + a]);
        if (data[offset] === x && data[offset + 1] === y && data[offset + 2] === z && data[offset + 3] === d) continue;
        attr.setXYZW(i, x, y, z, d);
        dirty = true;
      }
      if (dirty) attr.needsUpdate = true;
    }
    m.geometry.instanceCount = copies.length;
    m.visible = true;
  }
  hide() {
    this.node.visible = false;
  }
  dispose() {
    this.node.removeFromParent();
    this.release();
    this.node.material.dispose();
    this.node.customDepthMaterial?.dispose();
  }
}

/** Group only direct scene children with an unchanged material and transform
 * convention. Off-camera objects remain eligible for independent shadows.
 * Nothing is replaced in the scene graph while game code is running. */
export class MeshBatches {
  private readonly groups = new Map<
    THREE.BufferGeometry,
    { members: Set<Source>; material: Source['material']; depth: Source['customDepthMaterial']; batch?: Batch }
  >();
  private readonly repeated = new Set<THREE.BufferGeometry>();
  private readonly active: Batch[] = [];
  private readonly masked: Source[] = [];
  private readonly selected: Source[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly view = new THREE.Matrix4();
  private readonly bounds = new THREE.Sphere();

  constructor(private readonly scene: THREE.Scene) {}

  add(node: Source) {
    const key = node.geometry;
    let group = this.groups.get(key);
    if (!group) this.groups.set(key, (group = { members: new Set(), material: node.material, depth: node.customDepthMaterial }));
    if (node.material !== group.material || node.customDepthMaterial !== group.depth) return;
    group.members.add(node);
    if (group.members.size === threshold) this.repeated.add(key);
  }

  remove(node: Source) {
    const key = node.geometry,
      group = this.groups.get(key);
    if (!group) return;
    group.members.delete(node);
    if (group.members.size < threshold) this.repeated.delete(key);
    if (group.members.size === 0) {
      group.batch?.dispose();
      this.groups.delete(key);
    }
  }

  begin(camera: THREE.Camera) {
    if (!this.repeated.size || !camera.layers.isEnabled(0)) return;
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.scene.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
    for (const geo of this.repeated) {
      const group = this.groups.get(geo)!;
      const visible = this.selected;
      visible.length = 0;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      for (const node of group.members) {
        if (
          node.parent !== this.scene ||
          node.material !== group.material ||
          node.customDepthMaterial !== group.depth ||
          !node.visible ||
          node.layers.mask !== 1 ||
          !node.frustumCulled ||
          node.renderOrder !== 0 ||
          node.children.length ||
          node.scale.x <= 0 ||
          node.scale.y <= 0 ||
          node.scale.z <= 0
        )
          continue;
        if (node.matrixAutoUpdate) node.updateMatrix();
        if (!this.frustum.intersectsSphere(this.bounds.copy(geo.boundingSphere!).applyMatrix4(node.matrix))) continue;
        visible.push(node);
      }
      if (visible.length < threshold) continue;
      const batch = (group.batch ??= new Batch(visible[0], this.scene));
      batch.update(visible);
      this.active.push(batch);
      for (const node of visible) {
        this.masked.push(node);
        node.layers.mask = 0;
      }
    }
    this.selected.length = 0;
  }

  end() {
    for (const node of this.masked) node.layers.mask = 1;
    for (const batch of this.active) batch.hide();
    this.masked.length = this.active.length = 0;
  }
}
