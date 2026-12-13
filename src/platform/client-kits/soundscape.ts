import type { ClientLoop, LoopVoice, SynthVoice, Vec3 } from '@platform';
import type { ClientKit } from '@platform/client';

/** Continuous textures are sparse layers. Short voices supply a rhythm or melody
 * at particular locations. No downloaded samples and no network events. */
const beds: Record<string, LoopVoice> = {
  breeze(l) {
    l.noise({ freq: 225, filter: 'lowpass', q: 0.46, volume: 0.55 });
    l.noise({ freq: 1080, filter: 'bandpass', q: 1.5, volume: 0.12 });
  },
  rain(l) {
    l.noise({ freq: 400, filter: 'lowpass', q: 0.49, volume: 0.38 });
    l.noise({ freq: 1880, filter: 'bandpass', q: 0.65, volume: 0.26 });
    l.noise({ freq: 3800, filter: 'highpass', q: 0.45, volume: 0.16 });
  },
  brook(l) {
    l.noise({ freq: 430, filter: 'bandpass', q: 0.55, volume: 0.48 });
    l.noise({ freq: 1650, filter: 'bandpass', q: 0.72, volume: 0.3 });
    l.noise({ freq: 3520, filter: 'bandpass', q: 0.48, volume: 0.15 });
  },
  surf(l) {
    l.noise({ freq: 195, filter: 'lowpass', q: 0.69, volume: 0.61 });
    l.noise({ freq: 1020, filter: 'bandpass', q: 0.73, volume: 0.33 });
    l.noise({ freq: 3620, filter: 'highpass', q: 0.36, volume: 0.08 });
  },
  hearth(l) {
    l.noise({ freq: 212, filter: 'bandpass', q: 1.1, volume: 0.42 });
    l.noise({ freq: 517, filter: 'lowpass', q: 0.64, volume: 0.25 });
  },
};
const accents: Record<string, SynthVoice> = {
  mill(s) {
    s.noise({ filter: 'bandpass', from: 412, to: 118, duration: 0.7, volume: 0.29, attack: 0.16, q: 1.4 });
    s.tone({
      wave: 'triangle',
      from: 96,
      to: 111,
      attack: 0.19,
      duration: 0.51,
      volume: 0.14,
      lowpass: 410,
      vibrato: { rate: 5, depth: 2.5 },
    });
    s.noise({ filter: 'bandpass', from: 190, to: 119, delay: 0.45, duration: 0.14, volume: 0.28 });
  },
  brook(s) {
    for (let j = 0; j < 3; j++) {
      const hz = 400 + Math.random() * 540;
      s.tone({ from: hz * 0.73, to: hz * 1.28, attack: 0.012, delay: j * 0.17, duration: 0.09, volume: 0.027 });
    }
  },
  songbird(s) {
    for (let j = 0; j < 3; j++) {
      const hz = (j === 2 ? 1780 : 2090) * s.pitch;
      s.tone({
        from: hz,
        glide: [
          [0.042, hz * 1.27],
          [0.129, hz * (j === 0 ? 0.79 : 1.07)],
        ],
        duration: 0.17,
        delay: [0, 0.195, 0.49][j],
        wave: 'sine',
        attack: 0.025,
        volume: 0.061,
        vibrato: { rate: 20, depth: 27 },
      });
    }
  },
  gull(s) {
    s.tone({
      from: 930 * s.pitch,
      glide: [
        [0.087, 1530 * s.pitch],
        [0.43, 960 * s.pitch],
      ],
      wave: 'sine',
      attack: 0.09,
      duration: 0.58,
      volume: 0.092,
      fm: { ratio: 0.99, depth: 0.76, to: 0.2 },
      vibrato: { rate: 13, depth: 18 },
    });
    s.tone({ from: 1210 * s.pitch, to: 860 * s.pitch, delay: 0.56, attack: 0.074, duration: 0.43, volume: 0.064 });
  },
  crickets(s) {
    for (let j = 0; j < 5; j++)
      s.tone({ from: 3290 * s.pitch, to: 3410 * s.pitch, duration: 0.062, delay: j * 0.087, attack: 0.008, volume: 0.037 });
  },
  chimes(s) {
    for (const [offset, hz] of [
      [0, 784],
      [0.24, 1175],
      [0.66, 988],
    ]) {
      s.tone({ from: hz, duration: 2.05, delay: offset, volume: 0.09, attack: 0.014, fm: { ratio: 2.03, depth: 0.53, to: 0 } });
    }
  },
  hearth(s) {
    s.noise({ duration: 0.046, filter: 'bandpass', from: 1200, to: 390, volume: 0.21 });
    s.noise({ duration: 0.089, delay: 0.082, filter: 'highpass', from: 820, to: 1360, volume: 0.081 });
  },
};

export type AmbientSound = 'breeze' | 'rain' | 'brook' | 'surf' | 'hearth' | 'songbird' | 'gull' | 'crickets' | 'mill' | 'chimes';
export type AmbientSource = {
  sound: AmbientSound;
  /** Without a position this sound surrounds the listener. */
  at?: Vec3;
  /** Full range of the sound in blocks, including its fade. Default 24. */
  radius?: number;
  /** Relative gain in 0..1. */
  volume?: number;
  when?: 'day' | 'night' | 'always';
};
export type Soundscape = {
  sources: readonly AmbientSource[];
  volume?: number;
  /** Optional acoustics. Omit to preserve the game's existing mix. */
  space?: 'open' | 'valley' | 'room';
};
const prefix = 'by.ambient.';
type Bed = { sound: AmbientSound; gain: number; spot?: Vec3 };
const intervals: Partial<Record<AmbientSound, number>> = {
  songbird: 5.3,
  mill: 3.96,
  crickets: 1.37,
  chimes: 10,
  gull: 9,
  brook: 0.77,
  hearth: 0.45,
};
const clamp = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const up = { x: 0, y: 1, z: 0 };

/** A small spatial mixer. Related emitters (for instance along a stream) share
 * one stereo voice, independent of map size. The listener is the active camera.
 * Static sources are mixed four times a second. The Web Audio graph interpolates. */
export function soundscape({ sources, volume = 1, space }: Soundscape): ClientKit {
  if (sources.length > 512) throw Error('Use up to 512 ambient sources.');
  const gain = clamp(volume);
  const audible = new Map<AmbientSound, Bed>();
  const playing = new Map<AmbientSound, ClientLoop>();
  const next = new Map<AmbientSound, number>();
  let checkAt = 0;
  const stop = () => {
    for (const l of playing.values()) l.stop();
    playing.clear();
    next.clear();
  };
  return {
    name: 'sky.sounds',
    setup({ audio }) {
      if (!gain || !sources.length) return;
      if (space) {
        const size = space === 'valley' ? 2.14 : space === 'room' ? 1.19 : 0.78;
        audio.acoustics({ air: 1.08, reverb: { near: space === 'room' ? 0.16 : 0.054, far: 0.47, seconds: size, damp: 0.58 } });
      }
      const defined = new Set(sources.map((o) => o.sound));
      for (const sound of defined) {
        if (beds[sound]) audio.defineLoop(prefix + sound, beds[sound]);
        if (accents[sound]) audio.define(prefix + sound + '.call', accents[sound], { reverb: 0.7 });
      }
    },
    late(client) {
      if (!gain || !sources.length) return;
      if (!client.running) {
        if (playing.size || next.size) stop();
        return;
      }
      const t = client.time;
      if (t < checkAt) return;
      checkAt = t + 0.23;
      const { camera, audio, world } = client,
        eye = camera.position;
      const interior = !!world.raycast(eye, up, 23);
      const night = world.timeOfDay > 0.766 || world.timeOfDay < 0.23;
      audible.clear();
      for (const o of sources) {
        if ((o.when === 'night' && !night) || (o.when === 'day' && night)) continue;
        const sound = o.sound,
          a = o.at;
        let local = clamp(o.volume ?? 1) * gain;
        if (a) {
          const dx = eye.x - a.x,
            dy = eye.y - a.y,
            dz = eye.z - a.z;
          const k = (dx * dx + dy * dy + dz * dz) / Math.max(0.01, (o.radius ?? 24) ** 2);
          if (k >= 1) continue;
          local *= (1 - k) * (1 - k);
        }
        if (local < 0.015 || (audible.get(sound)?.gain ?? 0) >= local) continue;
        audible.set(sound, { sound, gain: local, spot: a });
      }
      for (const [sound, loop] of playing)
        if (!audible.has(sound)) {
          loop.stop();
          playing.delete(sound);
        }
      for (const { sound, gain: level, spot: at } of audible.values()) {
        const covered = at ? !world.lineOfSight(eye, at) : interior;
        const strength = level * (covered ? 0.26 : 1);
        const pulse =
          sound === 'surf'
            ? 0.56 + 0.35 * Math.sin(t * 0.73) + 0.084 * Math.sin(t * 1.24)
            : sound === 'breeze'
              ? 0.69 + 0.19 * Math.sin(t * 0.63) + 0.1 * Math.cos(t * 1.97)
              : 0.9 + 0.1 * Math.sin(t * 1.83);
        if (beds[sound]) {
          let loop = playing.get(sound);
          if (!loop) {
            loop = audio.loop(prefix + sound, { volume: 0, at });
            playing.set(sound, loop);
          }
          loop.set({ volume: 0.32 * pulse * strength, pitch: (0.73 + 0.26 * pulse) * (covered ? 0.65 : 1), at: at ?? null });
        }
        const gap = intervals[sound];
        if (!gap) continue;
        if (!next.has(sound)) next.set(sound, t + gap * (0.21 + Math.random() * 0.62));
        if (t < next.get(sound)!) continue;
        next.set(sound, t + gap * (sound === 'mill' ? 1 : 0.67 + Math.random() * 0.72));
        if (strength > 0.035) audio.play(prefix + sound + '.call', { at, volume: strength, pitch: 0.91 + 0.17 * Math.random() });
      }
    },
    dispose: stop,
  };
}
