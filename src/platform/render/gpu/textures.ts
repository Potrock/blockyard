import * as THREE from 'three';
import { biomeUpdates } from '../textures';
import { sampled, type Maps, type Surface, type TextureKind } from './layout';
import { Mipmaps, nextLevel } from './mips';

interface ImageBinding {
  id: number;
  view: GPUTextureView;
  sampler: GPUSampler;
}
interface Resident extends ImageBinding {
  texture: THREE.Texture;
  gpu: GPUTexture;
  version: number;
  dispose: () => void;
  used: number;
}

export function mapLayout(device: GPUDevice, maps: Maps) {
  const entries: GPUBindGroupLayoutEntry[] = [];
  for (const type of Object.values(maps)) {
    const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const depth = type === 'shadow' || type === 'depth' || type === 'depth4';
    entries.push({
      binding: entries.length,
      visibility,
      texture: {
        sampleType: depth ? 'depth' : type === 'load' ? 'unfilterable-float' : 'float',
        viewDimension: type === 'array' || type === 'blocks' ? '2d-array' : '2d',
        multisampled: type === 'depth4',
      },
    });
    if (sampled(type))
      entries.push({ binding: entries.length, visibility, sampler: { type: type === 'shadow' ? 'comparison' : 'filtering' } });
  }
  return device.createBindGroupLayout({ entries });
}

function format(texture: THREE.Texture): GPUTextureFormat {
  if (texture.format === THREE.RedFormat) return texture.type === THREE.FloatType ? 'r32float' : 'r8unorm';
  if (texture.format === THREE.RGFormat) return 'rg8unorm';
  return texture.colorSpace === THREE.SRGBColorSpace ? 'rgba8unorm-srgb' : 'rgba8unorm';
}
const wrap = (mode: THREE.Wrapping): GPUAddressMode =>
  mode === THREE.RepeatWrapping ? 'repeat' : mode === THREE.MirroredRepeatWrapping ? 'mirror-repeat' : 'clamp-to-edge';

export class TextureBank {
  private readonly sampled = new WeakMap<THREE.Texture, Resident>();
  private readonly resident = new Set<Resident>();
  private readonly rendered = new WeakMap<THREE.Texture, ImageBinding>();
  private readonly samplers = new Map<string, GPUSampler>();
  private groups = new WeakMap<GPUBindGroupLayout, Map<string, GPUBindGroup>>();
  private readonly black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private readonly white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly maps: Mipmaps;
  private serial = 0;
  private frame = 0;
  private biome?: THREE.Texture;

  constructor(private device: GPUDevice) {
    this.maps = new Mipmaps(device);
  }

  begin(biome: THREE.Texture) {
    if (this.biome !== biome) {
      this.detach();
      this.biome = biome;
    }
    if (++this.frame % 240 === 0) {
      for (const entry of this.resident) if (entry.used + 360 < this.frame) entry.dispose();
    }
  }

  detach() {
    if (this.biome && biomeUpdates.delete(this.biome)) this.biome.needsUpdate = true;
    this.biome = undefined;
  }

  private sampler(t: THREE.Texture, shadow = false) {
    const min = t.minFilter;
    const nearest = min === THREE.NearestFilter || min === THREE.NearestMipmapLinearFilter || min === THREE.NearestMipmapNearestFilter;
    const key = [t.wrapS, t.wrapT, min, t.magFilter, t.anisotropy, shadow].join('/');
    let sampler = this.samplers.get(key);
    if (!sampler) {
      const linear = t.magFilter !== THREE.NearestFilter;
      const mipLinear = min === THREE.LinearMipmapLinearFilter || min === THREE.NearestMipmapLinearFilter;
      sampler = this.device.createSampler({
        addressModeU: wrap(t.wrapS),
        addressModeV: wrap(t.wrapT),
        minFilter: nearest ? 'nearest' : 'linear',
        magFilter: linear ? 'linear' : 'nearest',
        mipmapFilter: mipLinear ? 'linear' : 'nearest',
        compare: shadow ? 'less-equal' : undefined,
        maxAnisotropy: linear && !nearest && mipLinear ? Math.max(1, Math.min(8, t.anisotropy)) : 1,
      });
      this.samplers.set(key, sampler);
    }
    return sampler;
  }

  /** Render targets own their GPU textures. Sampling uses the same layout as
   * an atlas apart from depth comparisons and multisampled depth. */
  target(t: THREE.Texture, view: GPUTextureView, shadow = false) {
    this.rendered.set(t, { id: ++this.serial, view, sampler: this.sampler(t, shadow) });
  }
  forget(t: THREE.Texture) {
    this.rendered.delete(t);
    this.groups = new WeakMap();
  }

  private map(t: THREE.Texture, kind: TextureKind): ImageBinding {
    const rendered = this.rendered.get(t);
    if (rendered) return rendered;
    const cached = this.sampled.get(t);
    if (cached && cached.version === t.version) {
      cached.used = this.frame;
      return cached;
    }
    if (t.isRenderTargetTexture || t instanceof THREE.DepthTexture) throw Error('Missing render target for ' + t.name);
    const image = t.image as { width: number; height: number; depth?: number; data?: Uint8Array | Float32Array } | undefined;
    if (!image?.width || !image.height) return this.map(this.black, kind);
    const { width, height } = image;
    const array = kind === 'array' || kind === 'blocks';
    const layers = array ? (image.depth ?? 1) : 1;
    const gpuFormat = format(t);
    const mips = t.generateMipmaps ? 1 + Math.floor(Math.log2(Math.max(width, height))) : 1;
    const device = this.device;
    let slot = cached;
    if (
      slot &&
      (slot.gpu.width !== width ||
        slot.gpu.height !== height ||
        slot.gpu.depthOrArrayLayers !== layers ||
        slot.gpu.mipLevelCount !== mips ||
        slot.gpu.format !== gpuFormat)
    ) {
      slot.dispose();
      slot = undefined;
    }
    if (!slot) {
      if (layers > device.limits.maxTextureArrayLayers) throw Error('Not enough block texture layers on this adapter');
      const gpu = device.createTexture({
        label: t.name || 'Surface image',
        size: [width, height, layers],
        format: gpuFormat,
        mipLevelCount: mips,
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_DST |
          (!array && (mips > 1 || !image.data) ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
      });
      const dispose = () => {
        t.removeEventListener('dispose', dispose);
        if (this.biome === t) this.detach();
        gpu.destroy();
        this.resident.delete(slot!);
        this.sampled.delete(t);
        this.groups = new WeakMap();
      };
      slot = {
        texture: t,
        gpu,
        id: ++this.serial,
        version: -1,
        used: this.frame,
        dispose,
        sampler: this.sampler(t),
        view: gpu.createView({ dimension: array ? '2d-array' : '2d' }),
      };
      this.resident.add(slot);
      this.sampled.set(t, slot);
      t.addEventListener('dispose', dispose);
    } else {
      const sampler = this.sampler(t);
      if (slot.sampler !== sampler) {
        slot.sampler = sampler;
        slot.id = ++this.serial;
      }
    }
    const texture = slot.gpu;
    if (image.data) {
      const pixelBytes = gpuFormat === 'r8unorm' ? 1 : gpuFormat === 'rg8unorm' ? 2 : 4;
      let pixels = image.data,
        w = width,
        h = height;
      for (let mipLevel = 0; mipLevel < (array ? mips : 1); mipLevel++) {
        if (mipLevel) {
          pixels = nextLevel(pixels as Uint8Array, w, h, layers, t.colorSpace === THREE.SRGBColorSpace);
          w >>= 1;
          h >>= 1;
        }
        device.queue.writeTexture(
          { texture, mipLevel },
          pixels.buffer,
          { offset: pixels.byteOffset, bytesPerRow: w * pixelBytes, rowsPerImage: h },
          [w, h, layers],
        );
      }
    } else {
      device.queue.copyExternalImageToTexture(
        { source: t.image as GPUCopyExternalImageSource, flipY: t.flipY },
        { texture, premultipliedAlpha: t.premultiplyAlpha },
        [width, height],
      );
    }
    if (!array) this.maps.generate(texture);
    if (this.biome === t) {
      biomeUpdates.set(t, (x, y, rgba) =>
        device.queue.writeTexture({ texture, origin: [x, y, 0] }, rgba.buffer, { offset: rgba.byteOffset, bytesPerRow: 64 }, [16, 16]),
      );
    }
    slot.version = t.version;
    slot.used = this.frame;
    return slot;
  }

  private readonly bindings: ImageBinding[] = [];
  group(layout: GPUBindGroupLayout, specs: [string, TextureKind][], material: Surface) {
    let cache = this.groups.get(layout);
    if (!cache) this.groups.set(layout, (cache = new Map()));
    let key = '';
    const bindings = this.bindings;
    for (let i = 0; i < specs.length; i++) {
      const [name, type] = specs[i];
      const t = name === 'baseMap' ? (material.map ?? this.white) : (material.uniforms?.[name]?.value ?? this.black);
      const binding = this.map(t, type);
      key += binding.id + '/';
      bindings[i] = binding;
    }
    let group = cache.get(key);
    if (!group) {
      const entries: GPUBindGroupEntry[] = [];
      for (let i = 0; i < specs.length; i++) {
        const image = bindings[i];
        entries.push({ binding: entries.length, resource: image.view });
        if (sampled(specs[i][1])) entries.push({ binding: entries.length, resource: image.sampler });
      }
      group = this.device.createBindGroup({ layout, entries });
      if (cache.size >= 1024) cache.clear();
      cache.set(key, group);
    }
    return group;
  }

  /** Discard local game assets on travel. Shared engine atlases are costly
   * to rebuild and remain valid across compatible games. */
  clearScene(shared: Set<THREE.Texture | undefined>) {
    for (const entry of this.resident) {
      if (!shared.has(entry.texture) && entry.texture !== this.black && entry.texture !== this.white) entry.dispose();
    }
    this.bindings.length = 0;
  }

  close() {
    this.detach();
    for (const entry of this.resident) entry.dispose();
  }
}
