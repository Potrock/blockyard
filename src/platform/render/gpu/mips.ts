// Block texture arrays have many layers but only 16 x 16 texels per layer.
// Downsample a whole level at a time, in linear light, instead of encoding
// thousands of 16-, 8-, 4-, and 2-pixel passes. Alpha remains coverage.
const light = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const encoded = Uint8Array.from({ length: 4097 }, (_, i) => {
  const c = i / 4096;
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
});

export function nextLevel(pixels: Uint8Array, w: number, h: number, layers: number, srgb: boolean) {
  const width = w >> 1,
    height = h >> 1,
    out = new Uint8Array(width * height * layers * 4);
  for (let row = 0; row < height * layers; row++) {
    let i = row * w * 8,
      j = row * width * 4;
    for (let x = 0; x < width; x++, i += 8, j += 4) {
      for (let c = 0; c < 4; c++) {
        const a = pixels[i + c],
          b = pixels[i + c + 4],
          d = pixels[i + c + 4 * w],
          e = pixels[i + c + 4 * w + 4];
        out[j + c] = srgb && c < 3 ? encoded[Math.round((light[a] + light[b] + light[d] + light[e]) * 1024)] : (a + b + d + e + 2) >> 2;
      }
    }
  }
  return out;
}

const filter = `
@group(0) @binding(0) var image:texture_2d<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  let p=vec2f(f32((i<<1u) & 2u),f32(i & 2u));
  return vec4f(p*2.-1.,0.,1.);
}
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
  let size=max(textureDimensions(image)>>vec2u(1u),vec2u(1u));
  return textureSampleLevel(image,linearSampler,p.xy/vec2f(size),0.);
}
`;

/** For non-array images, handle NPOT atlases and external images directly
 * on the device. The sampled mip and the attachment never overlap. */
export class Mipmaps {
  private readonly pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
  private readonly sampler;
  private readonly shader;
  constructor(private device: GPUDevice) {
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    this.shader = device.createShaderModule({ label: 'Atlas mips', code: filter });
  }

  generate(texture: GPUTexture) {
    if (texture.mipLevelCount <= 1) return;
    const format = texture.format;
    let pipeline = this.pipelines.get(format);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline({
        label: 'Atlas mips ' + format,
        layout: 'auto',
        vertex: { module: this.shader, entryPoint: 'vs' },
        fragment: { module: this.shader, entryPoint: 'fs', targets: [{ format }] },
      });
      this.pipelines.set(format, pipeline);
    }
    const encoder = this.device.createCommandEncoder();
    const view = (level: number) => texture.createView({ baseMipLevel: level, mipLevelCount: 1 });
    let src = view(0);
    for (let i = 1; i < texture.mipLevelCount; i++) {
      const dst = view(i);
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store' }] });
      const group = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: src },
          { binding: 1, resource: this.sampler },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
      src = dst;
    }
    this.device.queue.submit([encoder.finish()]);
  }
}
