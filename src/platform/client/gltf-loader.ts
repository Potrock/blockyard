import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { LoadingManager } from 'three';

/** Built-in characters and painted props never need a GLB parser. */
export function gltfLoader(manager?: LoadingManager) {
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
}
