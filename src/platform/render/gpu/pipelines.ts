import * as THREE from 'three';
import { drawLayout, source, type Program, type Surface } from './layout';
import { vertexLayout } from './geometry';
import { mapLayout } from './textures';
import { byName, identify } from './programs';
import type { Output } from './targets';

type SurfaceFormat = Pick<Output, 'samples' | 'color' | 'depth'>;

function blend(m: Surface): GPUBlendState | undefined {
  if (m.blending === THREE.NoBlending || (!m.transparent && m.blending === THREE.NormalBlending)) return;
  const custom = m.blending === THREE.CustomBlending;
  const additive = m.blending === THREE.AdditiveBlending || (custom && m.blendDst === THREE.OneFactor);
  const dstFactor = additive ? 'one' : 'one-minus-src-alpha';
  const srcFactor = m.premultipliedAlpha || (custom && m.blendSrc === THREE.OneFactor) ? 'one' : 'src-alpha';
  return { color: { srcFactor, dstFactor }, alpha: { srcFactor: additive ? srcFactor : 'one', dstFactor } };
}

/** No string allocation on ordinary draws. Each program targets either the
 * display, a fixed-format HDR surface or a shadow map. */
function variant(target: SurfaceFormat, m: Surface, negative: boolean) {
  const key =
    m.side |
    (m.blending << 2) |
    (target.samples === 4 ? 1 << 5 : 0) |
    (target.depth ? 1 << 6 : 0) |
    (negative ? 1 << 7 : 0) |
    (m.depthTest ? 1 << 8 : 0) |
    (m.depthWrite ? 1 << 9 : 0) |
    (m.transparent ? 1 << 10 : 0) |
    (m.alphaToCoverage ? 1 << 11 : 0) |
    (m.premultipliedAlpha ? 1 << 12 : 0);
  if (m.blending === THREE.CustomBlending || m.polygonOffset) {
    return `${key}/${m.blendSrc}/${m.blendDst}/${m.polygonOffset ? m.polygonOffsetUnits : 0}/${m.polygonOffset ? m.polygonOffsetFactor : 0}`;
  }
  return key;
}

/** One immutable layout and program per material variant. Any first use of
 * a pipeline key is cached, including cutouts, depth-only and MSAA targets. */
export class Technique {
  readonly layout;
  readonly attributes;
  readonly textures;
  readonly maps;
  private readonly pipelineLayout;
  private readonly shader;
  private readonly buffers;
  private readonly instances = new Map<number | string, GPURenderPipeline>();
  constructor(
    private device: GPUDevice,
    shared: GPUBindGroupLayout,
    readonly definition: Program,
  ) {
    const p = definition;
    this.layout = drawLayout(p);
    this.attributes = Object.entries(p.attributes ?? {}).map(([name, format]) => ({ name, format, key: name + '/' + format }));
    this.maps = Object.entries(p.maps ?? {});
    this.buffers = vertexLayout(p.attributes ?? {}, p.particles);
    this.textures = mapLayout(device, p.maps ?? {});
    this.pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [shared, this.textures] });
    this.shader = device.createShaderModule({ label: 'Blockyard ' + p.name, code: source(p, this.layout) });
  }

  private describe(target: SurfaceFormat, m: Surface, negative: boolean): GPURenderPipelineDescriptor {
    const p = this.definition;
    return {
      label: p.name,
      layout: this.pipelineLayout,
      vertex: { module: this.shader, entryPoint: 'vs', buffers: this.buffers },
      fragment: { module: this.shader, entryPoint: 'fs', targets: target.color ? [{ format: target.color, blend: blend(m) }] : [] },
      primitive: {
        frontFace: !!p.display !== negative ? 'ccw' : 'cw',
        topology: p.name === 'line' ? 'line-list' : 'triangle-list',
        cullMode: p.screen || m.side === THREE.DoubleSide ? 'none' : m.side === THREE.FrontSide ? 'back' : 'front',
      },
      depthStencil: target.depth
        ? {
            format: 'depth24plus',
            depthWriteEnabled: m.depthTest && m.depthWrite,
            depthCompare: m.depthTest ? 'less-equal' : 'always',
            depthBias: m.polygonOffset ? Math.round(m.polygonOffsetUnits) : 0,
            depthBiasSlopeScale: m.polygonOffset ? m.polygonOffsetFactor : 0,
          }
        : undefined,
      multisample: { count: target.samples, alphaToCoverageEnabled: target.samples > 1 && m.alphaToCoverage },
    };
  }

  async prepare(target: SurfaceFormat, m: Surface) {
    const key = variant(target, m, false);
    if (this.instances.has(key)) return;
    const pipeline = await this.device.createRenderPipelineAsync(this.describe(target, m, false));
    this.instances.set(key, pipeline);
  }

  pipeline(target: SurfaceFormat, m: Surface, negative: boolean) {
    const key = variant(target, m, negative);
    const prev = this.instances.get(key);
    if (prev) return prev;
    const pipeline = this.device.createRenderPipeline(this.describe(target, m, negative));
    this.instances.set(key, pipeline);
    return pipeline;
  }
}

export class Pipelines {
  private readonly programs = new Map<string, Technique>();
  constructor(
    private device: GPUDevice,
    private layout: GPUBindGroupLayout,
  ) {}
  get(m: Surface, g: THREE.BufferGeometry, msaa: boolean) {
    const name = identify(m, g, msaa);
    const cached = this.programs.get(name);
    if (cached) return cached;
    const def = byName.get(name);
    if (!def) throw Error('Unsupported material ' + (name || m.type));
    const program = new Technique(this.device, this.layout, def);
    this.programs.set(name, program);
    return program;
  }
}
