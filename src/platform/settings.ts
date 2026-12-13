import { kept } from './client/storage';
import { sanitize, type KeyBindings } from './player/keys';
import type { RenderSettings } from './render/pipeline';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  webgpu?: boolean;
  /** A reversible upper bound on the work per frame for integrated graphics and small devices. */
  performanceMode: boolean;
  renderDistance: number;
  shadows: ShadowQuality;
  msaa: boolean;
  bloom: boolean;
  godrays: boolean;
  ssr: boolean;
  clouds: boolean;
  renderScale: number;
  fov: number;
  sensitivity: number;
  /** Controllers: how fast the right stick turns (1 = the platform's), pulling it down looks down (false) or up, rumble, aim assist with guns. */
  stickSensitivity: number;
  invertY: boolean;
  /** The touch controls: how fast a finger turns the view (1 = the platform's). */
  touchSensitivity: number;
  vibration: boolean;
  aimAssist: boolean;
  viewBobbing: boolean;
  dayMinutes: number;
  occlusion: boolean;
  /** Controls moved off their default keys (see `player/keys.ts`). */
  keys: KeyBindings;
  /** Graphics lowered a notch at a time while frames are slow (these settings are the most it shows). */
  autoQuality: boolean;
  /** How loud everything is, and a game's music (`client.audio.music`), 0..1. */
  volume: number;
  music: number;
}

const KEY = 'voxel.settings.v1';

/**
 * A phone or tablet: no mouse to hover with, a finger to point. Its graphics chip is a laptop's at
 * best and its battery runs down, so its graphics start lower (auto quality goes down from there,
 * and back up while there's room).
 */
export function isHandheld(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
}

/** Browser hints are coarse and sometimes absent. Only use them for the initial choice. */
export function preferPerformance(cores: number | undefined, memoryGB: number | undefined, handheld: boolean): boolean {
  return !!((cores && cores <= (handheld ? 6 : 4)) || (memoryGB && memoryGB <= 4));
}

export function terrainWorkers(cores: number, handheld: boolean, performanceMode: boolean): number {
  const limit = performanceMode ? 2 : handheld ? 3 : 8;
  return Math.max(1, Math.min(limit, (cores || 4) - 2));
}

export function defaultSettings(): Settings {
  const dpr = window.devicePixelRatio || 1;
  const handheld = isHandheld();
  return {
    webgpu:false,
    performanceMode: preferPerformance(navigator.hardwareConcurrency, (navigator as Navigator & { deviceMemory?: number }).deviceMemory, handheld),
    renderDistance: handheld ? 8 : 12,
    shadows: handheld ? 'off' : 'high',
    msaa: !handheld,
    bloom: true,
    godrays: !handheld,
    ssr: !handheld,
    clouds: true,
    renderScale: handheld ? 0.7 : dpr > 1.5 ? 0.75 : 1,
    fov: 75,
    sensitivity: 1,
    stickSensitivity: 1,
    invertY: false,
    touchSensitivity: 1,
    vibration: true,
    aimAssist: true,
    viewBobbing: true,
    dayMinutes: 20,
    occlusion: true,
    keys: {},
    autoQuality: true,
    volume: 1,
    music: 0.7,
  };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = kept.get(KEY);
    if (raw) return restoreSettings(d, JSON.parse(raw));
  } catch {
    // Storage unavailable: use defaults.
  }
  return d;
}

/** The settings auto quality works within: a change to any of them starts it again from the top. */
export const GRAPHICS: (keyof Settings)[] = ['performanceMode','webgpu', 'shadows', 'msaa', 'bloom', 'godrays', 'ssr', 'clouds', 'renderScale', 'autoQuality'];

export function saveSettings(s: Settings) {
  kept.set(KEY, JSON.stringify(s));
}

const SHADOW: Record<ShadowQuality, [number, number]> = {
  off: [0, 64],
  low: [1024, 48],
  medium: [2048, 72],
  high: [3072, 96],
  ultra: [4096, 128],
};

/** Browser storage can outlive several editions of the settings menu. Read
 * each preference independently so one obsolete value cannot prevent startup. */
export function restoreSettings(defaults: Settings, data: unknown): Settings {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return defaults;
  const saved = data as Record<string,unknown>;
  const next = { ...defaults, keys: sanitize(saved.keys) };
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (typeof defaults[key] === 'boolean' && typeof saved[key] === 'boolean')
      Object.assign(next, { [key]:saved[key] });
  }
  if (typeof saved.shadows === 'string' && Object.hasOwn(SHADOW, saved.shadows)) next.shadows = saved.shadows as ShadowQuality;
  if (saved.shadows === false) next.shadows = 'off';
  // Preserve hand-tuned settings saved before the performance switch existed.
  if (saved.autoQuality === false && saved.performanceMode === undefined) next.performanceMode = false;
  const ranges = {
    renderScale:[0.4,1], renderDistance:[4,24], fov:[55,110], sensitivity:[0.2,3],
    stickSensitivity:[0.3,2.5], touchSensitivity:[0.3,3], dayMinutes:[2,60], volume:[0,1], music:[0,1],
  };
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const value = saved[key], [lo,hi] = ranges[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    next[key] = Math.max(lo,Math.min(hi,key === 'renderDistance' ? Math.round(value) : value));
  }
  return next;
}

export function toRenderSettings(s: Settings): RenderSettings {
  const [res, dist] = SHADOW[s.shadows];
  return {
    webgpu: !!s.webgpu&&!s.performanceMode,
    performanceMode: s.performanceMode,
    msaa: s.msaa ? 4 : 0,
    shadowRes: res,
    shadowDistance: dist,
    bloom: s.bloom,
    godrays: s.godrays,
    ssr: s.ssr,
    // In performance mode the outer drawing buffer is already scaled (canvasRatio).
    renderScale: s.performanceMode ? 1 : s.renderScale,
    clouds: s.clouds,
  };
}
