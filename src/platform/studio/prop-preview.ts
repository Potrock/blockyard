import * as THREE from 'three';
import { findModel, type AssetPack } from '../api/asset-pack';
import { decodeGlb } from '../api/pack-glb';
import { GltfLibrary, type ItemMesh } from '../client/gltf';
import { viewMesh } from '../client/view-arm';
import { fitProp, orient } from '../client-kits/firstperson/attachment';
import { fitAvatarProp } from '../client-kits/firstperson/quest-props';
import { cosmeticLook } from '../render/cosmetics';
import { viewMaterial } from '../render/viewmodel';
import { handLights, type PreviewProp } from '../ui/hand-preview';
import { handRecipe, type HandProp } from './hand-props';
import { palmContact } from './palm-contact';
import { suggestProp } from './prop-fit';
import { parseModel } from './stage';

/** Parse only on asset changes. Slider edits update a transform on one cached mesh.
 * A GLB keeps its original pivot. A recipe uses a centre pivot, as in generated code. */
export async function previewProp(packs: AssetPack[], key: string) {
  const model = findModel(packs, key);
  let item: ItemMesh, dispose: () => void;
  let unit = 1,
    pivot: HandProp['offset'] | undefined;
  if (model) {
    const asset = await parseModel(decodeGlb(model.glb).buffer);
    const models = new GltfLibrary(null);
    models.adopt(key, asset);
    dispose = () => models.dispose();
    try {
      item = models.item({ parts: [], gltf: { url: key } })!;
      if (!item?.geometry.getAttribute('position')?.count) throw Error('This model has no visible meshes.');
    } catch (e) {
      dispose();
      throw e;
    }
  } else {
    const recipe = handRecipe(packs, key);
    unit = recipe.scale;
    pivot = recipe.pivot;
    item = cosmeticLook(recipe.model);
    dispose = () => {
      item.geometry.dispose();
      item.albedo.dispose();
      item.emissive.dispose();
    };
  }
  const mesh = viewMesh(item, viewMaterial(handLights, THREE.DoubleSide, false, false, true));
  const surfaces = [{ positions: mesh.geometry.getAttribute('position').array, indices: mesh.geometry.index?.array }];
  const prop: PreviewProp = { anchor: new THREE.Group().add(mesh), angle: new THREE.Quaternion() };
  const avatar = new THREE.Mesh(mesh.geometry, mesh.material);
  item.geometry.computeBoundingBox();
  const base = item.geometry.boundingBox!.clone();
  if (pivot) base.translate(new THREE.Vector3(...pivot).multiplyScalar(-1 / 16));

  return {
    prop,
    avatar,
    /** Give an unfamiliar file a visible starting size without changing the original.
     * Prefer a GLB grip marker. Only suggest a closed grip for slender objects. */
    suggest(hand: HandProp, chooseMount = false) {
      suggestProp(hand, base, unit, item.points?.grip, chooseMount);
    },
    update(hand: HandProp) {
      prop.hand = hand.hand;
      prop.mount = hand.mount;
      prop.span = hand.span;
      prop.angle.setFromEuler(orient(hand.angle));
      const options = { ...hand, pivot, scale: unit * hand.scale };
      fitProp(mesh, options);
      mesh.updateMatrix();
      const contact = palmContact(hand, surfaces, mesh.matrix);
      return { ...fitAvatarProp(avatar, options), contact };
    },
    dispose() {
      prop.anchor.removeFromParent();
      avatar.removeFromParent();
      mesh.material.dispose();
      dispose();
    },
  };
}
