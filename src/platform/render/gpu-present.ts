/// <reference types="@webgpu/types" />
/** Optional WebGPU presentation. The WebGL world renderer still owns input and depth.
 * Sharpen low-contrast edges without exaggerating high-contrast voxel silhouettes. */
const code = `
@group(0) @binding(0) var frame: texture_2d<f32>;
@vertex fn vertexMain(@builtin(vertex_index) index:u32) -> @builtin(position) vec4f {
  let x=f32((index<<1u)&2u);
  let y=f32(index&2u);
  return vec4f(x*2.-1.,y*2.-1.,0.,1.);
}
fn pixel(p:vec2i) -> vec3f {
  return textureLoad(frame,clamp(p,vec2i(0),vec2i(textureDimensions(frame))-1),0).rgb;
}
@fragment fn fragmentMain(@builtin(position) position:vec4f) -> @location(0) vec4f {
  let p=vec2i(position.xy);
  let c=pixel(p);
  let l=pixel(p-vec2i(1,0)); let r=pixel(p+vec2i(1,0));
  let t=pixel(p-vec2i(0,1)); let b=pixel(p+vec2i(0,1));
  let hi=max(max(l,r),max(t,b)); let lo=min(min(l,r),min(t,b));
  let gain=0.56*(1.-smoothstep(.08,.58,dot(hi-lo,vec3f(.21,.72,.07))));
  let result=c+gain*(c-(l+r+t+b)*.25);
  return vec4f(clamp(result,min(c,lo)-.02,max(c,hi)+.02),1.);
}`;

export async function presenter(source: HTMLCanvasElement, lost: () => void) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw Error('No WebGPU adapter');
  const canvas = document.createElement('canvas');
  canvas.className = 'gpu-presentation';
  const context = canvas.getContext('webgpu');
  if (!context) throw Error('No GPU canvas');
  const device = await adapter.requestDevice();
  let texture: GPUTexture | undefined,
    group: GPUBindGroup | undefined,
    disposed = false;
  const close = () => {
    if (disposed) return;
    disposed = true;
    canvas.remove();
    texture?.destroy();
    context.unconfigure();
    device.destroy();
  };
  void device.lost.then(() => {
    if (!disposed) lost();
  });
  device.onuncapturederror = () => {
    if (!disposed) lost();
  };
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    const shader = device.createShaderModule({ code });
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: shader, entryPoint: 'vertexMain' },
      fragment: { module: shader, entryPoint: 'fragmentMain', targets: [{ format }] },
    });
    const draw = () => {
      if (disposed) return;
      const { width, height } = source;
      if (!width || !height) return;
      if (!texture || width !== canvas.width || height !== canvas.height) {
        texture?.destroy();
        canvas.width = width;
        canvas.height = height;
        texture = device.createTexture({
          size: [width, height],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: texture.createView() }],
        });
      }
      device.queue.copyExternalImageToTexture({ source }, { texture }, [width, height]);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group!);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      if (!canvas.isConnected) source.after(canvas);
    };
    return { draw, close };
  } catch (e) {
    close();
    throw e;
  }
}
