import type { Client } from '@platform/client';

/**
 * Skyship's own sounds, synthesised on each screen (`client.audio.define`): a beacon's bell as
 * it's lit, and the hull's thud against rock. The server plays them by name (`audio.play('bell')`).
 */
export function defineSounds(client: Client) {
  const a = client.audio;
  a.define('bell', (s) => {
    for (const [f, d] of [
      [784, 0],
      [1175, 0.14],
      [1568, 0.28],
    ])
      s.tone({ wave: 'sine', from: f * s.pitch, duration: 1.6, delay: d, attack: 0.004, volume: 0.22 });
  });
  a.define('lift', (s) => {
    s.noise({ duration: 0.4, filter: 'highpass', from: 350, to: 1700, volume: 0.14 });
    for (const f of [294, 440, 587])
      s.tone({ wave: 'sine', from: f * 0.7 * s.pitch, to: f * s.pitch, duration: 0.52, delay: f * 0.00024, attack: 0.06, volume: 0.115 });
  });
  a.define('thud', (s) => {
    s.noise({ duration: 0.6, filter: 'lowpass', from: 500, to: 70, volume: 0.7 });
    s.tone({ wave: 'sine', from: 95 * s.pitch, to: 38 * s.pitch, duration: 0.55, volume: 0.55 });
  });
}
