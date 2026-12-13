# Weather and spatial audio

In an Open world draft, use **Scene → Sculpt terrain → World** for weather, density, time, day cycle and ambient volume. See [terrain settings](TERRAIN.md) for MCP edits. The preset turns on location-based sounds where the world has water or landmarks. The controls below work in a custom game too.

## Weather

In `client.ts`, use `client.world.weather({kind: 'rain', intensity: 0.7})` once to start or replace an effect. Clear it with `client.world.weather(null)`. You can change the effect during the game. Avoid calling every frame. A client effect persists until changed or the game closes.

| Field | Values |
| --- | --- |
| `kind` | `rain`, `snow`, `petals` or `fireflies` |
| `intensity` | Density from 0 to 1. Default 1. |
| `wind` | Optional `{x,z}` drift velocity in blocks per second. Each axis is limited to ±12. |

`client.world.timeOfDay` follows the room clock from 0 to 1. `client.time` measures seconds since this screen opened. For shared changes to weather, decide on the server, send the chosen setting to each player, and send the current setting to new arrivals too.

The field moves around the active camera. A small local surface map keeps precipitation above solid roofs and water, including new blocks. It uses full voxel heights. Separate model geometry has no effect on it. Snow and rain affect sunlight, distant haze and water reflections. Handheld and performance settings reduce the number of particles.

## Ambient sounds

Start a custom game with location-based sound and snow in `client.ts`.

```ts
import { defineClient } from '@platform/client';
import { firstPerson, figures, sounds, soundscape } from '@platform/client/kits';
import { shared } from './shared';

export default defineClient(shared, {
  kits: [
    ...sounds.standard(),
    ...firstPerson.standard(),
    figures.humanoid(),
    soundscape({
      volume: 0.7,
      space: 'valley',
      sources: [
        { sound: 'breeze', volume: 0.26 },
        { sound: 'brook', at: { x: 8, y: 63.4, z: -3 }, radius: 18 },
        { sound: 'brook', at: { x: 9, y: 63.4, z: 5 }, radius: 18 },
        { sound: 'songbird', at: { x: 5, y: 74, z: -6 }, when: 'day' },
        { sound: 'crickets', at: { x: 5, y: 70, z: -6 }, when: 'night' },
      ],
    }),
  ],
  setup(client) {
    client.world.weather({kind: 'snow', intensity: 0.6, wind: {x: 0.45, z: -0.1}});
  },
});
```

Choose `breeze`, `rain`, `brook`, `surf`, `hearth`, `mill`, `gull`, `songbird`, `crickets` or `chimes`. For sources covering a large area, place several along the path or shore. Each sound uses at most one continuous voice, focused on the strongest source, with distance fading and muffling behind a wall. The kit supports up to 512 sources.

- `at` is a world position in blocks. Place emitters just outside solid geometry for a direct sound. Omit for a surrounding sound.
- `radius` defaults to 24 blocks. `volume` on the source or the whole group ranges from 0 to 1. `when` is `day`, `night` or `always` (default).
- Optional `space` sets the whole game's acoustics to `open`, `room` or `valley`. Omit to preserve your existing mix.
- For individual moving sources use `client.audio.loop(name, {at, volume})`, update the handle with `set({at, pitch})` and `stop()` it on disposal. Use `client.audio.play(name, {at})` for a one-shot voice. Games can define voices with `client.audio.define` and `client.audio.defineLoop`.

The Open world kit `landscapeView(plan)` already manages weather and ambient sounds. When adding another mix to that template, set `ambience` to 0 to silence its default voices.
