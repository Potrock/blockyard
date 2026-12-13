import * as THREE from 'three';
import { Shaders } from '../shaders';
import { type Program, type Surface } from './layout';

/** Map a platform material to a native program. Unsupported materials cause
 * an orderly WebGL fallback. Never omit a mesh just to stay on the adapter. */
const shaders = new Map(Object.entries(Shaders).map(([k, v]) => [v.fragment, k]));

export function identify(material: Surface, geometry: THREE.BufferGeometry, msaa: boolean) {
  if (material instanceof THREE.LineBasicMaterial) return 'line';
  if (material instanceof THREE.MeshBasicMaterial) return material.map ? 'picture' : 'solid';
  const name = shaders.get(material.fragmentShader ?? '') ?? material.name;
  const d = material.defines;
  switch (name) {
    case 'chunk':
      return d?.CUTOUT ? 'leaves' : 'chunk';
    case 'entity':
    case 'entityShadow': {
      if (d?.SCENERY_INSTANCES) return name + 'Copies';
      let key = name;
      if (d?.SKINNED) {
        const packed =
          geometry.getAttribute('skinIndex')?.array instanceof Uint8Array &&
          geometry.getAttribute('skinWeight')?.array instanceof Uint8Array;
        key += packed ? 'ByteSkin' : 'Skin';
      }
      if (name === 'entity' && d?.VERTEX_COLOR) key += 'Color';

      return key;
    }
    case 'copy':
    case 'godrays':
    case 'composite':
      return name + (msaa ? '4' : '');
    case 'heldItem':
      return name + (d?.FINGERS ? 'Palm' : '') + (d?.CONTACT ? 'Contact' : '') + (d?.VERTEX_COLOR ? 'Color' : '');
    default:
      return name;
  }
}

import { effects } from './effects';
import { held } from './held';
import { bodies } from './bodies';
import { terrain } from './terrain';
import { post } from './post';
export const programs: Program[] = [...post, ...terrain, ...bodies, ...held, ...effects];
export const byName = new Map(programs.map((p) => [p.name, p]));
