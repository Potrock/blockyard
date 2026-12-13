import * as THREE from 'three';
import type { TextureBank } from './textures';

export interface Output {
  width: number;
  height: number;
  /** A shadow pass has no colour attachment. */
  color?: GPUTextureFormat;
  depth: boolean;
  samples: number;
  view?: GPUTextureView;
  resolve?: GPUTextureView;
  z?: GPUTextureView;
  used: boolean;
}
type Resident = Output & { dispose: () => void };
const colorFormat: GPUTextureFormat = 'rgba16float';

/** Render targets follow the engine's logical lifetimes, including adaptive
 * resolution changes. Only the active backend allocates the full-size HDR data.
 * Keep the multisample colour surface for when water resumes the same pass. */
export class Targets {
  private readonly outputs = new Map<THREE.WebGLRenderTarget, Resident>();
  constructor(
    private device: GPUDevice,
    private textures: TextureBank,
  ) {}

  use(rt: THREE.WebGLRenderTarget, shadow = false): Output {
    const found = this.outputs.get(rt);
    if (found) return found;
    const { width, height } = rt;
    const samples = rt.samples ? 4 : 1;
    if (width > this.device.limits.maxTextureDimension2D || height > this.device.limits.maxTextureDimension2D)
      throw Error('Requested resolution exceeds adapter size');
    const owned: GPUTexture[] = [];
    const allocate = (label: string, format: GPUTextureFormat, sampleCount: number, sampled = true) => {
      const texture = this.device.createTexture({
        label,
        size: [width, height],
        format,
        sampleCount,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | (sampled ? GPUTextureUsage.TEXTURE_BINDING : 0),
      });
      owned.push(texture);
      return texture.createView();
    };
    const depth = !!rt.depthTexture;
    const format = shadow ? undefined : colorFormat;
    let view: GPUTextureView | undefined, resolve: GPUTextureView | undefined;
    const depthTexture = rt.depthTexture;
    const colorTexture = rt.texture;
    if (format) {
      view = allocate('Scene colour', format, samples, samples === 1);
      if (samples === 4) resolve = allocate('Resolved colour', format, 1);
      this.textures.target(colorTexture, resolve ?? view);
    }
    const z = depth ? allocate(shadow ? 'Light depth' : 'Scene depth', 'depth24plus', samples) : undefined;
    if (z && depthTexture) this.textures.target(depthTexture, z, shadow);
    const dispose = () => {
      rt.removeEventListener('dispose', dispose);
      if (depthTexture) this.textures.forget(depthTexture);
      this.textures.forget(colorTexture);
      for (const t of owned) t.destroy();
      this.outputs.delete(rt);
    };
    const result = { width, height, color: format, depth, samples, view, resolve, z, dispose, used: false };
    this.outputs.set(rt, result);
    rt.addEventListener('dispose', dispose);
    return result;
  }

  pass(encoder: GPUCommandEncoder, target: Output, clear: boolean) {
    const loadOp = target.used && !clear ? 'load' : 'clear';
    target.used = true;
    return encoder.beginRenderPass({
      label: target.color ? 'Blockyard scene' : 'Blockyard sun depth',
      colorAttachments: target.view
        ? [
            {
              view: target.view,
              resolveTarget: target.resolve,
              loadOp,
              storeOp: 'store',
              clearValue: [0, 0, 0, 1],
            },
          ]
        : [],
      depthStencilAttachment: target.z
        ? {
            view: target.z,
            depthLoadOp: loadOp,
            depthStoreOp: 'store',
            depthClearValue: 1,
          }
        : undefined,
    });
  }

  close() {
    for (const entry of this.outputs.values()) entry.dispose();
  }
}
