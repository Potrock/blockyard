import type { Weather } from '@platform';
import type { Client, ClientKit } from '@platform/client';
import type { LandscapePlan } from '@platform/art';
import { soundscape, type AmbientSource } from './soundscape';

/** Keep a bounded group of water emitters, one near the shore of each audible
 * cell. The soundscape mixer combines the sources into a single water voice. */
export function landscapeSounds({ settings: s, ground, buildings }: LandscapePlan) {
  const sources: AmbientSource[] = [];
  if (s.ambience) {
    if (s.preset !== 'flat') sources.push({ sound: 'breeze', volume: s.preset === 'peaks' ? 0.64 : 0.32 });
    if (s.weather === 'rain' && s.intensity) sources.push({ sound: 'rain', volume: Math.sqrt(s.intensity / 100) });
    const size = Math.round(Math.sqrt(ground.heights.length)),
      r = Math.floor(size / 2);
    const wet = (x: number, z: number) => ground.heights[x + z * size] < 63;
    for (let b = 0; b < size; b += 8)
      for (let a = 0; a < size; a += 8) {
        let best = Infinity,
          closest: AmbientSource | undefined;
        for (let z = b; z < Math.min(size, b + 8); z++)
          for (let x = a; x < Math.min(size, a + 8); x++) {
            if (
              !wet(x, z) ||
              !x ||
              x === size - 1 ||
              !z ||
              z === size - 1 ||
              (wet(x - 1, z) && wet(x + 1, z) && wet(x, z + 1) && wet(x, z - 1))
            )
              continue;
            const d = (x - a - 4) ** 2 + (z - b - 4) ** 2;
            if (d < best) {
              best = d;
              closest = {
                sound: s.preset === 'coast' ? 'surf' : 'brook',
                at: { x: x - r + 0.5, z: z - r + 0.5, y: 63.38 },
                radius: 22,
                volume: 0.91,
              };
            }
          }
        if (closest) sources.push(closest);
      }
    for (const site of buildings.sites) {
      const at = { x: site.x + 0.5, y: site.y + 2, z: site.z + 0.5 };
      switch (site.kind) {
        case 'mill':
          sources.push({ sound: 'mill', at: { ...at, y: at.y + 3 }, radius: 27, volume: 0.91 });
          break;
        case 'cabin':
          sources.push({ sound: 'hearth', at, radius: 11, volume: 0.82 });
          break;
        case 'beacon':
        case 'pier':
          sources.push({ sound: 'gull', at: { ...at, y: at.y + 5 }, when: 'day', volume: 0.82, radius: 35 });
          break;
        case 'orchard':
          sources.push(
            { sound: 'songbird', when: 'day', at, radius: 27, volume: 0.78 },
            { sound: 'crickets', when: 'night', at, radius: 25, volume: 0.64 },
          );
          break;
      }
    }
  }
  return sources;
}
export function skyEffect(s: LandscapePlan['settings'], time: number): Weather | null {
  const night = time < 0.23 || time > 0.766;
  const kind =
    s.weather !== 'auto'
      ? s.weather
      : s.preset === 'flat'
        ? 'clear'
        : s.preset === 'peaks'
          ? 'snow'
          : night
            ? 'fireflies'
            : s.preset === 'valley'
              ? 'petals'
              : 'clear';
  if (kind === 'clear' || !s.intensity) return null;
  return { kind, intensity: (s.intensity / 100) * (s.weather === 'auto' && kind === 'petals' ? 0.54 : 1) };
}

/** A landscape's weather follows real room time, including user time edits. */
export function landscapeAir(plan: LandscapePlan): ClientKit {
  const ambient = soundscape({
    sources: landscapeSounds(plan),
    volume: plan.settings.ambience / 100,
    space: plan.settings.preset === 'valley' ? 'valley' : 'open',
  });
  let state: Weather['kind'] | undefined, current: Client | undefined;
  let check = 0;
  return {
    name: 'world.air',
    setup(client) {
      current = client;
      ambient.setup?.(client);
    },
    frame(client, dt) {
      if (client.time >= check) {
        check = client.time + 0.3;
        const effect = skyEffect(plan.settings, client.world.timeOfDay);
        if (effect?.kind !== state) {
          client.world.weather(effect);
          state = effect?.kind;
        }
      }
      ambient.frame?.(client, dt);
    },
    dispose() {
      if (state) current?.world.weather(null);
      state = undefined;
      current = undefined;
      ambient.dispose?.();
    },
  };
}
