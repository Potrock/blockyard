import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import type { Client } from '@platform/client';
import { landscapePlan, readLandscape } from '@platform/art';
import { WeatherField, weatherCount } from '../../src/platform/render/weather';
import { Environment } from '../../src/platform/render/environment';
import { skyEffect, landscapeSounds, landscapeAir } from '../../src/platform/client-kits/landscape';
import { soundscape } from '../../src/platform/client-kits/soundscape';

function roof() {
  const scene = new Scene(),
    patches: number[][] = [];
  const fx = new WeatherField(scene, (x, z, n) => {
    patches.push([x, z, n]);
    return new Uint16Array(n * n);
  });
  const eye = new Vector3(0.5, 86, -0.5),
    light = new Vector3(1, 1, 1);
  equal(scene.children.length, 1);
  equal(weatherCount('rain', 1, true), 1215);
  equal(weatherCount('snow', 0.56, false), 1053);
  equal(weatherCount('rain', 0.56, true), 680);
  equal(weatherCount('snow', 100, true), weatherCount('snow', 1, true));
  throws(() => fx.configure({ kind: 'rain', wind: { x: NaN, z: 0 } }), /Invalid weather/);
  fx.configure({ kind: 'rain', intensity: 0.65 });
  fx.update(eye, light, 1 / 60, false);
  for (let i = 0; i < 10; i++) fx.update(eye, light, 1 / 60, false);
  deepStrictEqual(patches, [[-16, -17, 32]]);
  eye.z = -7;
  fx.update(eye, light, 1 / 60, false);
  deepStrictEqual(patches.at(-1), [-16, -23, 32]);
  const env = new Environment();
  env.paused = true;
  env.update(0);
  const intensity = env.lightColor.length();
  env.overcast = fx.overcast;
  env.update(0);
  ok(env.lightColor.length() < intensity * 0.6);
  env.overcast = 0;
  env.update(0);
  equal(env.lightColor.length(), intensity);
  fx.configure({ kind: 'rain', intensity: 0 });
  fx.update(eye, light, 1, false);
  ok(!scene.children[0].visible);
  fx.dispose();
  equal(scene.children.length, 0);
}
function sounds() {
  const at = { x: 0, y: 70, z: 5 };
  let now = 0,
    sun = 0.55,
    under = false,
    live = true;
  let started = 0,
    stopped = 0;
  const calls: string[] = [],
    volumes: number[] = [],
    sky: (string | undefined)[] = [];
  const client = {
    get time() {
      return now;
    },
    get running() {
      return live;
    },
    world: {
      get timeOfDay() {
        return sun;
      },
      raycast: () => (under ? {} : null),
      lineOfSight: () => !under,
      weather: (v: { kind: string } | null) => sky.push(v?.kind),
    },
    audio: {
      acoustics() {},
      define() {},
      defineLoop() {},
      loop() {
        started++;
        return {
          set({ volume }: { volume: number }) {
            volumes.push(volume);
          },
          stop() {
            stopped++;
          },
        };
      },
      play(name: string) {
        calls.push(name);
      },
    },
    camera: { position: { x: 0, y: 70, z: 0 } },
  } as unknown as Client;
  const scene = soundscape({
    sources: [
      { sound: 'brook', at },
      { sound: 'brook', at: { ...at, x: 6 } },
      { sound: 'songbird', when: 'day', at },
      { sound: 'crickets', when: 'night', at },
    ],
  });
  scene.setup?.(client);
  const frame = (time: number) => {
    now = time;
    scene.late?.(client, 1 / 60);
  };
  frame(0);
  frame(0.08);
  frame(0.16);
  equal(volumes.length, 1, 'bound the number of ray probes');
  under = true;
  frame(0.25);
  ok(volumes[1] < volumes[0] * 0.4, 'dampen covered sources');
  under = false;
  frame(10);
  equal(started, 1, 'combine nearby water voices');
  ok(calls.includes('by.ambient.songbird.call'));
  ok(!calls.includes('by.ambient.crickets.call'));
  sun = 0.81;
  frame(11);
  frame(16);
  ok(calls.includes('by.ambient.crickets.call'));
  live = false;
  frame(17);
  equal(stopped, started);
  live = true;
  frame(18);
  equal(started, 2);
  scene.dispose?.();
  equal(stopped, started);
  const plan = landscapePlan();
  ok(landscapeSounds(plan).some((o) => o.sound === 'brook'));
  ok(landscapeSounds(plan).some((o) => o.sound === 'mill'));
  const field = landscapeAir(plan);
  field.setup?.(client);
  field.frame?.(client, 1 / 60);
  now++;
  sun = 0.5;
  field.frame?.(client, 1 / 60);
  field.dispose?.();
  deepStrictEqual(sky, ['fireflies', 'petals', undefined]);
  equal(stopped, started);
}
export default function weather() {
  roof();
  sounds();
  equal(skyEffect(readLandscape({ preset: 'peaks' }), 0)?.kind, 'snow');
  equal(skyEffect(readLandscape({ weather: 'rain', intensity: 0 }), 0.5), null);
  equal(skyEffect(readLandscape({ preset: 'flat' }), 0.8), null);
  equal(landscapeSounds(landscapePlan({ ambience: 0 })).length, 0);
  throws(() => readLandscape({ weather: 'none' }), /weather/);
  throws(() => readLandscape({ ambience: -1 }), /ambience/);
}
