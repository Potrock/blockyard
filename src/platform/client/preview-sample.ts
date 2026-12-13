import type { Runtime } from '../runtime';
import type { PreviewQuery, PreviewSample, SampleReply } from '../preview';

/** Only the active game canvas, on an explicit request from its Studio parent. No display,
 * page or window capture. Most samples are just local counters, without any pixel readback. */
export function samplePreview(rt: Runtime, query: PreviewQuery, send: (m: SampleReply) => void) {
  const request = query.request;
  if (typeof request !== 'string' || request.length > 64 || !request) return;
  const error = (message: string) => send({ t: 'studioReply', request, error: message });
  if (rt.afterPreviewDraw) return error('Another capture is pending.');
  const sample = () => {
    try {
      const result: PreviewSample = { metrics: rt.previewMetrics() };
      if (query.image) {
        const canvas = rt.frameCanvas;
        const out = document.createElement('canvas');
        const scale = Math.min(1, 1024 / Math.max(canvas.width, canvas.height));
        out.width = Math.max(1, Math.round(canvas.width * scale));
        out.height = Math.max(1, Math.round(canvas.height * scale));
        const ctx = out.getContext('2d', { alpha: false });
        if (!ctx) return error('The preview could not draw the capture.');
        ctx.drawImage(canvas, 0, 0, out.width, out.height);
        const encoded = out.toDataURL('image/jpeg', .86);
        if (!encoded.startsWith('data:image/jpeg;base64,') || encoded.length > 1600000)
          return error('The canvas could not be encoded. Try a smaller preview.');
        result.jpeg = encoded.slice(encoded.indexOf(',') + 1);
      }
      send({ t: 'studioReply', request, sample: result });
    } catch {
      error('Could not read the game canvas.');
    }
  };
  if (query.image) rt.afterPreviewDraw = sample;
  else sample();
}
