export const renderBackends = ['webgl', 'webgpu-loading', 'webgpu', 'webgl-fallback'] as const;
export type RenderBackend = (typeof renderBackends)[number];

/** The only fields that can leave a Studio game frame through the inspector. No player names,
 * chat, account, source, storage, DOM, network logs, keyboard state or developer commands. */
export interface PreviewMetrics {
  mode: string;
  /** Older sandbox frames can omit the renderer. */
  backend?: RenderBackend;
  fps: number;
  cpuMs: number;
  drawCalls: number;
  triangles: number;
  players: number;
  entities: number;
  health: number;
  camera: { x: number; y: number; z: number };
  position: { x: number; y: number; z: number } | null;
  width: number;
  height: number;
}

export interface PreviewSample {
  metrics: PreviewMetrics;
  jpeg?: string;
}

export interface PreviewQuery {
  t: 'studioSample';
  request: string;
  image: boolean;
}

export type SampleReply = { t: 'studioReply'; request: string; sample?: PreviewSample; error?: string };

/** An uploaded client can also call postMessage directly. Rebuild a fixed-size record before
 * displaying or serializing anything supplied by its frame. Never forward the original object. */
export function previewSample(raw: PreviewSample | undefined, wantImage: boolean): PreviewSample | undefined {
  const m = raw?.metrics;
  if (!m || typeof m.mode !== 'string' || m.mode.length > 24) return;
  const { mode, backend, fps, cpuMs, drawCalls, triangles, players, entities, health, width, height } = m;
  if (backend !== undefined && !renderBackends.includes(backend)) return;
  if (![fps, cpuMs, health].every(Number.isFinite) ||
      ![drawCalls, triangles, players, entities, width, height].every(Number.isSafeInteger)) return;
  const point = (v: PreviewMetrics['position']) =>
    v && [v.x, v.y, v.z].every(Number.isFinite) ? { x: v.x, y: v.y, z: v.z } : null;
  const camera = point(m.camera), position = point(m.position);
  if (!camera || (!position && m.position !== null)) return;
  const metrics = { mode, ...(backend ? { backend } : {}), fps, cpuMs, drawCalls, triangles, players, entities, health, width, height, camera, position };
  if (!wantImage) return { metrics };
  const jpeg = raw.jpeg;
  if (typeof jpeg !== 'string' || jpeg.length < 64 || jpeg.length > 1600000 || !jpeg.startsWith('/9j/')) return;
  return { metrics, jpeg };
}
