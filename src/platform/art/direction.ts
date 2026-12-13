import { Blueprint, materials, type Finish, type HudTheme, type WorldLighting } from '@platform';

/** The same finish names as the scene library. Each role is a six-digit sRGB colour. */
export type ArtFinish = Finish;
export interface ArtPalette {
  ink: string;
  base: string;
  trim: string;
  metal: string;
  foliage: string;
  light: string;
  accent: string;
}
const surfaces = ['paver', 'timber', 'enamel', 'lamp', 'canvas', 'leaves', 'gem'] as const;
export type Surface = (typeof surfaces)[number];
export type Motif = 'flower' | 'wings' | 'star' | 'heart';

const palettes: Record<ArtFinish, { colors: ArtPalette; lighting: WorldLighting }> = {
  Orchard: {
    colors: { ink: '#38291e', base: '#d9a96d', trim: '#468c55', metal: '#e2953e', foliage: '#70ac49', light: '#fff2c0', accent: '#ffb447' },
    lighting: { sunlight: '#ffebc2', skylight: '#e6ffed', haze: 0.94, cloudCover: 0.32 },
  },
  Coast: {
    colors: { ink: '#192d52', base: '#ffe4af', trim: '#3e78ce', metal: '#f7a942', foliage: '#409972', light: '#fffefa', accent: '#ff9866' },
    lighting: { sunlight: '#fff4d7', skylight: '#caf9ff', haze: 0.8, cloudCover: 0.26 },
  },
  Ember: {
    colors: { ink: '#341c2c', base: '#ae7263', trim: '#db4c39', metal: '#e9954c', foliage: '#957d4b', light: '#ffefd4', accent: '#ffad51' },
    lighting: { sunlight: '#ffd097', skylight: '#ffdcf7', haze: 1.52, cloudCover: 0.36 },
  },
  Midnight: {
    colors: { ink: '#171531', base: '#666282', trim: '#5848be', metal: '#ad9dcd', foliage: '#346380', light: '#d0f3ff', accent: '#77eaff' },
    lighting: { sunlight: '#dbcaff', skylight: '#b6caff', haze: 1.25, cloudCover: 0.15 },
  },
  Alpine: {
    colors: { ink: '#182f3f', base: '#b4c6d0', trim: '#4c80aa', metal: '#ddb781', foliage: '#40897b', light: '#f4ffff', accent: '#90f5ff' },
    lighting: { sunlight: '#fffaf1', skylight: '#c1deff', haze: 1.12, cloudCover: 0.48 },
  },
  Garden: {
    colors: { ink: '#401e38', base: '#eeba76', trim: '#349465', metal: '#f3a446', foliage: '#4aa460', light: '#fff5d7', accent: '#ff7c99' },
    lighting: { sunlight: '#ffdfc3', skylight: '#ffdfef', haze: 1.38, cloudCover: 0.32 },
  },
  Harbor: {
    colors: { ink: '#112943', base: '#e4ecef', trim: '#157c98', metal: '#eea53b', foliage: '#4b9e74', light: '#fff6dc', accent: '#ffd36b' },
    lighting: { sunlight: '#fff0ce', skylight: '#c8fbff', haze: 0.8, cloudCover: 0.38 },
  },
  Festival: {
    colors: { ink: '#311a41', base: '#f6d198', trim: '#c73645', metal: '#e49037', foliage: '#459e77', light: '#fff9dc', accent: '#ffda55' },
    lighting: { sunlight: '#ffe29e', skylight: '#f1ddff', haze: 0.98, cloudCover: 0.24 },
  },
};

// Ten pixels across, read left to right. A one-pixel drop shadow follows any silhouette.
const motifs: Record<Motif, string[]> = {
  flower: ['....ww....', '...wwww...', '.ww.ww.ww.', 'wwww**wwww', 'wwww**wwww', '.ww.ww.ww.', '...wwww...', '....ww....'],
  wings:  ['..........', 'www....www', '.www..www.', '....**....', '.ww****ww.', '..ww**ww..', '....ww....', '..........'],
  star:   ['....ww....', '....ww....', '...w**w...', 'www****www', '..ww**ww..', '...wwww...', '..ww..ww..', '..w....w..'],
  heart:  ['.www..www.', 'wwwwwwwwww', 'ww*wwwwwww', 'wwwwwwwwww', '.wwwwwwww.', '..wwwwww..', '...wwww...', '....ww....'],
};

function pattern(motif: Motif) {
  if (!Object.hasOwn(motifs, motif)) throw Error('Choose a motif from ' + Object.keys(motifs).join(', '));
  return motifs[motif];
}

function mix(a: string, b: string, t: number) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const channel = (s: number) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t);
  return '#' + ((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0');
}

/** All detail is painted once into the regular 16 × 16 atlas. No image requests or live materials. */
function surface(colors: ArtPalette, kind: Surface, color: string, motif?: Motif) {
  const { ink, light, metal, accent } = colors;
  const edge = mix(color, ink, 0.46), shadow = mix(color, ink, 0.22), low = mix(color, ink, 0.07);
  const high = mix(color, light, 0.14), rim = mix(color, light, 0.41);
  const brass = mix(metal, ink, 0.44);
  const design = motif && pattern(motif);

  function paint(x: number, y: number): string {
    const u = Math.min(x, 15 - x);
    const v = Math.min(y, 15 - y);
    if (design && x >= 3 && x <= 12) {
      const pixel = design[y - 4]?.[x - 3];
      if (pixel === 'w') return kind === 'paver' ? accent : light;
      if (pixel === '*') return metal;
      const above = design[y - 5]?.[x - 3];
      if (above && above !== '.') return edge;
    }
    switch (kind) {
      case 'paver':
        if (x === 0 || y === 0 || u + v < 2) return shadow;
        if (x === 15 || y === 15) return low;
        if (x === 1 || y === 1) return rim;
        return (x + y * 3) % 13 < 2 ? high : color;
      case 'timber': {
        const j = y % 8, i = (x + (y < 8 ? 0 : 7)) % 16;
        if (j === 0 || i === 0) return edge;
        if (j === 1 || i === 1) return rim;
        if ((i === 3 || i === 14) && (j === 3 || j === 6)) return shadow;
        if (j === 7) return shadow;
        // Two courses, offset butt joints and short strokes along the grain.
        const grain = (i + j * j * 3) % 13;
        return grain <= 3 ? high : grain > 8 ? low : color;
      }
      case 'enamel':
        if (y === 0 || y === 13) return light;
        if (y < 3 || y === 14) return metal;
        if (y === 3 || y === 15 || x === 0) return ink;
        if (y === 4 || x === 1) return rim;
        if (u === 2 && (y === 7 || y === 8)) return y === 7 ? light : metal;
        return y >= 11 || x === 15 ? edge : y >= 9 ? shadow : color;
      case 'lamp':
        if (u === 0 || v < 2) return v === 1 && u >= 2 ? metal : ink;
        if (u === 1 || v === 2 || u + v <= 5) return brass;
        if (u === 2 || v === 3 || (u === 3 && v <= 5)) return metal;
        return u + v >= 11 ? light : rim;
      case 'canvas':
        if (x === 0 || y === 15) return low;
        if ((x === 1 && y % 4 < 2) || (y === 14 && x % 4 < 2)) return high;
        return (x ^ y) % 7 === 0 ? low : color;
      case 'leaves': {
        // Overhanging tiers of little leaf clusters with turned tips.
        const i = (x + (y < 8 ? 0 : 4)) % 8;
        const j = (y + (i < 3 ? 1 : i > 5 ? 2 : 0)) % 8;
        if (j === 7) return edge;
        if (j > 4 || i === 0) return shadow;
        if ((i === 2 || i === 3) && j === 1) return rim;
        return i < 4 || j === 0 ? high : color;
      }
      case 'gem':
        if (u === 0 || v === 0) return x === 0 || y === 0 ? high : low;
        if (x + y < 8) return high;
        if (x > y + 6 || y > x + 6) return low;
        return x + y >= 22 ? low : color;
    }
  }
  return { paint };
}

const hudCss = `
.stat, .objective, .healthbar {
  border: 1px solid color-mix(in srgb, var(--hud-accent) 42%, transparent);
  background: var(--hud-paper);
  box-shadow: 0 3px 0 color-mix(in srgb, var(--hud-ink) 50%, transparent);
  border-radius: 9px;
  color: var(--hud-fg);
}
.objective { border-bottom: 3px solid var(--hud-accent); font-weight: 700; }
.stat-value, .healthbar-text { font-variant-numeric: tabular-nums; }
.banner-title {
  color: var(--hud-accent);
  text-shadow: 0 3px 0 var(--hud-ink), 0 5px 18px var(--hud-ink);
  letter-spacing: .025em;
}
.banner-sub {
  display: inline-block;
  background: var(--hud-paper);
  color: var(--hud-fg);
  border-radius: 7px;
  padding: 6px 13px;
  font-size: clamp(12px, 1.3vw, 15px);
  text-transform: none;
  letter-spacing: .01em;
  max-width: 82vw;
  white-space: normal;
}`;

/**
 * Match a game to a scene finish with one palette. Pick the parts you need.
 * const art = artDirection('Harbor', { accent: '#ffd36b' });
 * world.lighting = art.lighting; hud.theme = art.theme({ css: extra });
 * blocks.panel = { texture: art.tile('enamel', 'trim', 'wings') };
 * game.fx.burst(at, art.bursts.collect);
 */
export function artDirection(name: ArtFinish = 'Orchard', overrides: Partial<ArtPalette> = {}) {
  if (!Object.hasOwn(palettes, name)) throw Error('Choose an art finish from ' + Object.keys(palettes).join(', '));
  const preset = palettes[name];
  const colors = { ...preset.colors, ...overrides };
  for (const [role, hex] of Object.entries(colors)) {
    if (!Object.hasOwn(preset.colors, role)) throw Error('Choose a colour role from ' + Object.keys(preset.colors).join(', '));
    if (!/^#[a-f0-9]{6}$/i.test(hex)) throw Error('Expected #rrggbb for ' + role);
  }

  // Identical face painters share one atlas layer. Scope the cache to a single palette.
  const tiles = new Map<string, ReturnType<typeof surface>>();
  const tile = (kind: Surface, tone: keyof ArtPalette | `#${string}` = 'base', motif?: Motif) => {
    if (!surfaces.includes(kind)) throw Error('Choose a surface from ' + surfaces.join(', '));
    const hex = tone.startsWith('#') ? tone : colors[tone as keyof ArtPalette];
    if (!/^#[a-f0-9]{6}$/i.test(hex)) throw Error('Unknown colour ' + tone);
    const key = [kind, hex, motif].join('/');
    let tile = tiles.get(key);
    if (!tile) tiles.set(key, (tile = surface(colors, kind, hex, motif)));
    return tile;
  };
  /** Matching relief for client.scenery. Centred on its back, projecting along +Z.
   * Override any of its three layers with a game block name. */
  const badge = (motif: Motif, blocks: { frame?: string; face?: string; center?: string } = {}) => {
    const { dark, light, accent } = materials(name);
    const badge = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 12, y: 10, z: 3 });
    const mask = pattern(motif);
    for (let row = 0; row < 8; row++) for (let i = 0; i < 10; i++) {
      const c = mask[row][i];
      if (c === '.') continue;
      const x = i + 1, y = 8 - row;
      badge.fill({ x: x - 1, y, z: 0 }, { x: x + 1, y, z: 0 }, blocks.frame ?? dark)
        .fill({ x, y: y - 1, z: 0 }, { x, y: y + 1, z: 0 }, blocks.frame ?? dark)
        .set(x, y, 1, blocks.face ?? light);
      if (c === '*') badge.set(x, y, 2, blocks.center ?? accent);
    }
    return { blueprint: badge, pivot: { x: 6, y: 5, z: 0 } };
  };
  const theme = (options: HudTheme = {}): HudTheme => ({
    display: "'Barlow Condensed', system-ui, sans-serif",
    text: 'system-ui, sans-serif',
    ...options,
    colors: {
      accent: colors.accent, ink: colors.ink, paper: colors.ink + 'ed', text: colors.light,
      danger: '#ff6862', good: '#8bdd7b', ...options.colors,
    },
    css: hudCss + '\n' + (options.css ?? ''),
  });
  const bursts = {
    collect: { color: colors.accent, count: 10, speed: 1.8, gravity: -1, size: 0.095, glow: 0.85, life: 0.55, drag: 2 },
    checkpoint: { color: colors.accent, count: 24, speed: 3.5, gravity: -2, size: 0.11, glow: 1, life: 0.9, drag: 1.2 },
    launch: { color: colors.light, count: 14, speed: 2.5, gravity: 3, size: 0.085, glow: 0.85, life: 0.55, drag: 1 },
  };
  return { colors: { ...colors }, lighting: { ...preset.lighting }, tile, badge, theme, bursts };
}
