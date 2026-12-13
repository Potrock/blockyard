import { sea, type SeaChart, type VoyageDisplay } from '@platform/art';
import type { ClientLoop, SynthKit } from '@platform';
import type { Client } from '@platform/client';

const chords = [
  [50, 57, 62, 66, 69, 76], [47, 54, 59, 62, 66, 73], [43, 50, 59, 62, 69, 71], [45, 52, 57, 64, 69, 73],
  [50, 57, 62, 66, 69, 74], [42, 49, 61, 64, 69, 73], [43, 50, 59, 62, 67, 71], [45, 52, 61, 64, 69, 76],
];
const motifs = [[74, 76, 78], [81, 78, 76], [74, 71, 69], [73, 76, 81], [86, 81, 78], [76, 78, 73], [71, 69, 67], [69, 73, 74]];
const beat = 0.43;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function bar(s: SynthKit, k: number, sailing: boolean) {
  const chord = chords[k];
  s.tone({ from: hz(chord[0] - 12), wave: 'triangle', attack: 0.085, duration: 2.6, hold: 0.15, lowpass: 260, volume: 0.17 });
  for (const [offset, j] of [[0, 0], [1, 2], [1.55, 3], [2, 4], [3, 1], [4, 3], [5, 2]]) {
    const f = hz(chord[j]);
    s.tone({ wave: 'sine', from: f, attack: 0.007, duration: 1.25, delay: beat * offset, volume: j < 2 ? 0.16 : 0.092,
      fm: { ratio: 2.01, depth: f * 0.97, to: 0 } });
    if (sailing && (j === 2 || j === 3)) {
      s.noise({ delay: beat * offset, duration: 0.096, from: 3180, to: 1300, filter: 'bandpass', q: 1.5, volume: 0.052 });
    }
  }
  if (sailing || k % 4 === 0) {
    for (let j = 0; j < 3; ++j) {
      const f = hz(motifs[k][j]);
      s.tone({ wave: 'triangle', from: f * 0.998, to: f, delay: [0, 2.07, 3][j] * beat, attack: 0.092, hold: j === 2 ? 0.33 : 0,
        duration: j === 1 ? 0.58 : 1.56, volume: 0.068, lowpass: 1650, vibrato: { rate: 4.7, depth: f * 0.004 } });
    }
  }
}

/** The score uses Web Audio voices. A change in wind adds the melody at the next bar. */
export function seaBreeze(client: Client, plan: SeaChart) {
  const { audio, fx } = client;
  let surf: ClientLoop | null = null;
  let barAt = 0, phrase = 0, effectAt = 0, callAt = 8, wakeAt = 0, cast = false, splashed = false, sent = 0;
  const eye = { x: 0, y: 0, z: 0 }, spot = { ...eye }, start = { ...eye }, finish = { ...eye };
  for (let k = 0; k < chords.length; ++k) {
    audio.define('swPort' + k, s => bar(s, k, false), { reverb: 0.19 });
    audio.define('swSail' + k, s => bar(s, k, true), { reverb: 0.2 });
  }
  audio.defineLoop('swSea', l => {
    l.noise({ freq: 230, filter: 'lowpass', q: 0.52, volume: 0.61 });
    l.noise({ freq: 1350, filter: 'bandpass', q: 0.45, volume: 0.41 });
    l.noise({ freq: 4700, filter: 'highpass', q: 0.4, volume: 0.12 });
  });
  audio.define('swCall', s => {
    s.tone({ from: 890, glide: [[0.085, 1480], [0.38, 1110]], wave: 'sine', attack: 0.063, duration: 0.52,
      volume: 0.11, fm: { ratio: 0.99, depth: 730, to: 10 }, vibrato: { rate: 14, depth: 19 } });
    s.tone({ from: 1370, to: 980, wave: 'sine', attack: 0.08, delay: 0.47, duration: 0.34, volume: 0.064 });
  }, { reverb: 0.58 });
  const release = () => {
    if (cast) client.camera.release(0.35);
    cast = false;
  };
  const stop = () => { surf?.stop(); surf = null; release(); };
  const frame = (data: VoyageDisplay | null) => {
    if (!data || !client.running) { if (surf || cast) stop(); return; }
    const { time, me } = client;
    const i = plan.islands[data.stop] ?? plan.islands[0];
    const { x, y, z } = me.position;
    const boat = data.sailing;
    const speed = boat ? Math.min(1, Math.abs(boat.speed) / 10) : 0;
    if (data.cast) {
      const at = data.cast;
      if (!cast) {
        const dx = at.x - x, dz = at.z - z, length = Math.hypot(dx, dz) || 1;
        // The sails reach 2.7 m from the skiff centre, including on a broadside cast.
        const d = Math.min(boat ? 4.12 : 6, length - 1);
        // Begin beside the line so the airborne float never passes through
        // the lens. Follow the arc in, then settle on the water.
        const side = (boat ? 2.18 : 1.2) / length;
        const forward = boat ? .433 : .13;
        start.x = x + dz * side + dx * forward;
        start.z = z - dx * side + dz * forward;
        start.y = sea + (boat ? 3.95 : 3.2);
        finish.x = at.x - dx / length * d;
        finish.z = at.z - dz / length * d;
        finish.y = sea + (boat ? 2.82 : 3.35);
        sent = time;
        cast = true;
        splashed = false;
      }
      const t = Math.min(1, (time - sent) * 1.6);
      const glide = t * t * (3 - 2 * t);
      eye.x = start.x + (finish.x - start.x) * glide;
      eye.y = start.y + (finish.y - start.y) * glide;
      eye.z = start.z + (finish.z - start.z) * glide;
      const strike = data.bite !== null && data.bite >= 0;
      spot.x = at.x;
      spot.z = at.z;
      spot.y = sea + 0.43 + 0.67 * (1 - t) + (strike ? 0.16 : 0);
      client.camera.take({ position: eye, target: spot, fov: 60 - 16 * glide, hands: true });
      if (!splashed && time - sent > 0.46) {
        splashed = true;
        fx.burst(at, { count: 12, color: '#e2fff5', speed: 1.8, size: 0.1, gravity: 4.25, life: 0.52 });
      }
    } else if (cast) release();
    if (time >= effectAt) {
      effectAt = time + 0.115;
      surf ??= audio.loop('swSea', { volume: 0 });
      const tide = 0.62 + 0.32 * Math.sin(time * 1.04) + 0.09 * Math.cos(time * 1.68);
      surf.set({ volume: 0.028 + 0.088 * tide + speed * 0.095, pitch: 0.71 + 0.21 * tide + speed * 0.18 });
      if (time >= callAt && i.index === 0) {
        audio.play('swCall', { volume: 0.26 });
        callAt = time + 18 + 8 * Math.sin(time);
      }
      if (time >= barAt) {
        const part = phrase % 12;
        if (audio.music > 0 && part < chords.length) audio.play((boat ? 'swSail' : 'swPort') + part, { volume: audio.music * 0.61 });
        ++phrase;
        barAt = Math.max(barAt, time - 0.09) + 6 * beat;
      }
      if (i.kind === 'lagoon' && Math.abs(x - i.x) < 28 && Math.abs(z - i.z) < 28) {
        fx.particles({ x: i.x + 0.5 + 1.8 * Math.sin(time * 6), y: 66.22, z: i.z - 4.2 }, [0.63, 1, 1],
          { count: 5, spread: 0.68, speed: 1.6, up: 1.9, size: 0.16, life: 0.66, gravity: 6.5, collide: false });
      }
      if (i.kind === 'caldera' && Math.abs(x - i.x) < 37 && Math.abs(z - i.z) < 37) {
        fx.particles({ x: i.x - 0.85, y: 80.3, z: i.z - 7.5 }, [0.95, 0.37, 0.075],
          { count: 2, speed: 1.45, spread: 1.9, up: 1.6, glow: 0.6, size: 0.125, gravity: -0.78, life: 2.6, collide: false });
      }
      if (data.cast && splashed) {
        const hit = (data.bite ?? -1) >= 0;
        fx.particles({ ...data.cast, y: sea + 0.12 }, [0.75, 1, 1],
          { count: hit ? 4 : 1, spread: 0.19, speed: hit ? 1.6 : 0.35, size: 0.064, gravity: 2.5, life: 0.54, collide: false });
      }
    }
    if (!boat || speed <= 0.12 || time < wakeAt) return;
    wakeAt = time + 0.051;
    const dx = Math.sin(boat.bearing), dz = Math.cos(boat.bearing);
    for (const s of [-1, 1]) {
      const trail = 1.85 * Math.sign(boat.speed);
      const side = s * 1.53;
      const start = { x: x + dx * trail + dz * side, y: y + 0.14, z: z + dz * trail - dx * side };
      fx.particles(start, [0.72, 0.96, 1], { count: 3, speed: 0.7, spread: 0.24, size: 0.145, gravity: 4, life: 0.65,
        velocity: { x: dz * side * speed, y: 0.95, z: -dx * side * speed }, collide: false });
      if (speed > 0.7) fx.particles({ x: x - dx * 0.84 + dz * side, y: y + 0.21, z: z - dz * 0.84 - dx * side },
        [0.63, 0.93, 0.97], { count: 1, speed: 1.6, gravity: 6, life: 0.54, up: 1.65, size: 0.105, collide: false });
    }
  };
  return { frame, stop };
}
