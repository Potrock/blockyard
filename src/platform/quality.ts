import { kept } from './client/storage';
import type { Settings, ShadowQuality } from './settings';

/** Graphics as drawn: the settings, and the pixel ratio the canvas is drawn at. */
export interface Look {
  settings: Settings;
  dpr: number;
}

/** Scale authored detail distances with the projected screen size. On the
 * lean renderer leave more room for moving figures and nearby gameplay.
 * Keep the bounds finite during resize and transient camera transitions. */
export function detailScale(height:number,fov:number,performance:boolean) {
  const pixels=Math.min(1,Math.sqrt(Math.max(1,height)/720));
  const focal=Math.tan(75*Math.PI/360)/Math.tan(Math.min(160,Math.max(10,fov))*Math.PI/360);
  const zoom=Math.min(1.55,Math.max(1,focal));
  return (performance ? Math.max(.27,.4*pixels) : Math.max(.75,pixels))*zoom;
}

// Keep the browser UI at its native resolution. Bound the 3D canvas even on a 4K monitor.
export function canvasRatio(look: Look, width: number, height: number): number {
  if (!look.settings.performanceMode) return look.dpr;
  // Let the browser upscale the finished canvas. Running the filmic pass at desktop
  // resolution would make it cost the same even at the lowest quality level.
  return Math.min(look.dpr, 1, Math.sqrt(1_280_000 / Math.max(1, width * height))) * look.settings.renderScale;
}

const PERFORMANCE_SCALE = [0.8, 0.7, 0.6, 0.5, 0.4];

const SHADOWS: ShadowQuality[] = ['off', 'low', 'medium', 'high', 'ultra'];
const atMost = (q: ShadowQuality, max: ShadowQuality) => SHADOWS[Math.min(SHADOWS.indexOf(q), SHADOWS.indexOf(max))];

/**
 * The notches auto quality steps down through, each on top of the ones before, what's missed
 * least first: on a slow graphics chip the full-screen passes (anti-aliasing, the shadow map,
 * reflections, bloom) and the number of pixels are most of a frame.
 */
const NOTCHES: ((l: Look) => void)[] = [
  (l) => (l.settings.renderScale = Math.min(l.settings.renderScale, 0.85)),
  (l) => (l.settings.msaa = false),
  (l) => (l.settings.godrays = false),
  (l) => (l.settings.shadows = atMost(l.settings.shadows, 'low')),
  (l) => (l.settings.renderScale = Math.min(l.settings.renderScale, 0.7)),
  (l) => (l.settings.ssr = false),
  (l) => (l.settings.bloom = false),
  (l) => {
    l.settings.shadows = 'off';
    l.settings.clouds = false;
  },
  // A high-density screen drawn at one pixel per point: the final pass (and everything sized by
  // the canvas) a quarter of the work. The scene keeps about the detail it had.
  (l) => {
    if (l.dpr <= 1) return;
    l.settings.renderScale = Math.min(1, l.settings.renderScale * l.dpr);
    l.dpr = 1;
  },
  (l) => (l.settings.renderScale = Math.min(l.settings.renderScale, 0.75)),
  (l) => (l.settings.renderScale = Math.min(l.settings.renderScale, 0.6)),
];
const LIGHT_NOTCHES = PERFORMANCE_SCALE.slice(1).map(scale =>
  (l: Look) => (l.settings.renderScale = Math.min(l.settings.renderScale, scale)),
);
const GRAPHICS_FIELDS = ['renderScale', 'msaa', 'godrays', 'shadows', 'ssr', 'bloom', 'clouds'] as const;
const ALL_LEVELS = Array.from({ length: NOTCHES.length + 1 }, (_, i) => i);

/** Seconds of frames judged at a time. */
const WINDOW = 1.5;
/** Frames slower than this on average (ms, about 45 fps) are too slow... */
const SLOW = 22;
/** ...and faster than this (about 57 fps) have room to spare. */
const FAST = 17.5;
/** A frame longer than this (ms) is a hitch, unless `CRAWL` of them come in a row... */
const HITCH = 250;
const CRAWL = 3;
/** ...and one longer than this was the page away (asleep, behind a dialog). */
const AWAY = 10_000;
/** Seconds of room to spare before a notch back up is tried (doubling each time one fails). */
const UP_WAIT = 12;
const UP_WAIT_MAX = 240;
/** Notches in a row that bought nothing: frames aren't held up by the graphics (a browser capped at 30, a busy processor). */
const FUTILE = 3;

/**
 * Automatic quality: the player's graphics settings are the most it shows. While frames are too
 * slow it goes down a notch at a time (letting each settle, then judging the next second and a
 * half), and when they've had room to spare for a while it tries one back up, waiting twice as
 * long next time if that was too much. Notches that make no difference are undone: a frame rate
 * the graphics aren't holding back isn't worth a worse picture.
 */
export class AutoQuality {
  // Keep saved levels stable across different screens and user preferences.
  // The feedback loop moves only between distinct visual settings.
  private levels = ALL_LEVELS;
  private position = 0;
  get level(): number { return this.levels[this.position]; }
  private get limit(): number { return this.levels.length - 1; }
  enabled = true;
  private severe = 0;
  private samples: number[] = [];
  private span = 0;
  /** Frames over `HITCH` in a row. */
  private hitches = 0;
  /** Seconds still to wait after a change (new targets, shaders, the scene settling). */
  private settle = 3;
  private roomFor = 0;
  private upWait = UP_WAIT;
  /** A notch up was just tried: if the next window is slow, go back and wait longer. */
  private trying = false;
  /** The last notch down: the average frame time before it, and the level it went from. */
  private before: { mean: number; from: number } | null = null;
  /** Notches down in a row that bought nothing, and the level before the first of them. */
  private futile = 0;
  private futileFrom = 0;
  /** Stopped (notches made no difference) at this frame time: starts again only if frames get much slower. */
  private stalled: number | null = null;

  /** How many notches there are. */
  static get notches(): number {
    return NOTCHES.length;
  }

  /** The player's settings as drawn at this level. */
  apply(s: Settings, dpr: number): Look {
    let look: Look = { settings: { ...s }, dpr };
    // Skip the normal ladder's effects, already off in this profile. Preserve the player's
    // preferences so switching it off restores their exact configuration.
    if (s.performanceMode) {
      look.dpr = Math.min(1, dpr);
      const v = look.settings;
      v.shadows = 'off';
      v.msaa = v.bloom = v.godrays = v.ssr = v.clouds = false;
      v.renderScale = Math.min(s.renderScale, PERFORMANCE_SCALE[0]);
    }
    if (!this.enabled) return look;

    // Build this list on settings changes, never per frame. Trying to turn
    // off three already-disabled effects used to trip the "no benefit" stop
    // before a machine could try a single useful change.
    const requested = this.level;
    const notches = s.performanceMode ? LIGHT_NOTCHES : NOTCHES;
    this.levels = [0];
    this.position = 0;
    let last = look;
    for (let i = 0; i < notches.length; i++) {
      const next = { settings: { ...last.settings }, dpr: last.dpr };
      notches[i](next);
      if (last.dpr === next.dpr && GRAPHICS_FIELDS.every(key => last.settings[key] === next.settings[key])) continue;
      last = next;
      this.levels.push(i + 1);
      if (i + 1 <= requested) {
        this.position = this.limit;
        look = next;
      }
    }
    return look;
  }

  /**
   * From `level` (the one this machine settled on last time, or 0 when the player has just changed
   * their settings), measured afresh.
   */
  reset(level = 0) {
    this.levels = ALL_LEVELS;
    this.position = Math.max(0, Math.min(NOTCHES.length, Math.floor(level) || 0));
    this.samples = [];
    this.severe = 0;
    this.span = 0;
    this.hitches = 0;
    this.settle = 3;
    this.roomFor = 0;
    this.upWait = UP_WAIT;
    this.trying = false;
    this.before = null;
    this.futile = 0;
    this.stalled = null;
  }

  /**
   * One frame, `ms` after the last, while playing. Returns true when the level changed (the
   * caller applies it). Ignore isolated stalls, count sustained hitches in the rolling window
   * and step down quickly when even five consecutive frames fail to exceed 10 fps.
   */
  frame(ms: number): boolean {
    if (!this.enabled || ms <= 0 || ms > AWAY) {
      this.hitches = this.severe = 0;
      return false;
    }
    this.severe = ms >= 100 ? this.severe + 1 : 0;
    if (this.severe >= 5 && this.position < this.limit) {
      this.severe = 0;
      this.samples.length = 0;
      this.span = 0;
      this.before = this.stalled = null;
      this.futile = 0;
      this.trying = false;
      return this.change(Math.max(2, this.limit - 2 - this.position));
    }
    if (ms <= HITCH) this.hitches = 0;
    else if (++this.hitches < CRAWL) return false;
    this.samples.push(ms);
    this.span += ms / 1000;
    if (this.span < WINDOW) return false;
    const mean = trimmedMean(this.samples);
    const span = this.span;
    this.samples = [];
    this.span = 0;
    if (this.settle > 0) {
      this.settle -= span;
      return false;
    }
    if (mean > SLOW) return this.slow(mean);
    this.trying = false;
    this.before = null;
    this.futile = 0;
    if (mean < FAST) {
      this.roomFor += span;
      if (this.level > 0 && this.roomFor >= this.upWait) return this.change(-1);
    } else this.roomFor = 0;
    return false;
  }

  private slow(mean: number): boolean {
    this.roomFor = 0;
    if (this.trying) {
      // The notch up was too much: back down, and wait longer before trying again.
      this.trying = false;
      this.upWait = Math.min(UP_WAIT_MAX, this.upWait * 2);
      this.before = null;
      return this.change(1);
    }
    if (this.stalled !== null) {
      if (mean < this.stalled * 1.25) return false;
      this.stalled = null;
    }
    if (this.before !== null && mean > this.before.mean * 0.96) {
      if (this.futile++ === 0) this.futileFrom = this.before.from;
    } else this.futile = 0;
    if (this.futile >= FUTILE) {
      // The last few notches bought nothing: undo them and stop here.
      this.stalled = mean;
      this.futile = 0;
      this.before = null;
      return this.change(this.futileFrom - this.position);
    }
    if (this.position >= this.limit) return false;
    this.before = { mean, from: this.position };
    // Far too slow (under about 23 fps): two notches at once.
    return this.change(mean > SLOW * 2 ? 2 : 1);
  }

  private change(by: number): boolean {
    const was = this.position;
    this.position = Math.max(0, Math.min(this.limit, this.position + by));
    if (by < 0 && this.stalled === null) this.trying = true;
    this.roomFor = 0;
    this.settle = 1;
    return this.position !== was;
  }
}

const KEY = 'voxel.quality.v1';

/** The level auto quality settled on last time on this machine (0 if none). */
export function savedQuality(): number {
  return Number(kept.get(KEY)) || 0;
}

export function saveQuality(level: number) {
  kept.set(KEY, String(level));
}

/** The mean with the slowest tenth left out (hitches: loading a chunk, a garbage collection). */
function trimmedMean(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const kept = s.slice(0, Math.max(1, Math.ceil(s.length * 0.9)));
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}
