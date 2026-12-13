# Art direction for Blockyard

Use this guide when you want a game to feel at home beside the built-in games. **The house style is optional.** Bring your own materials, art style and self-contained `.glb` files, mix them with voxel props or use just the shared avatar. See [Asset packs](ASSETS.md) for JSON, GLB import and MCP previews.

You can also start from a [playable course](COURSES.md). The course designer lets you change individual colours, keep only the geometry, move each objective or try your own art alongside the original scenery. The same options are available to an assistant over MCP.

## Start with scale and silhouette

Use [Compare size](ASSETS.md#compare-size-with-a-player) to see a model at the same scale as your character, with metre rulers. A local assistant can send the same model to `preview_asset_pack` with `reference` set to its ID.

- One world block is one metre. +Y is up. A character or a voxel asset faces +Z. A player looking straight ahead at spawn yaw zero looks down −Z, so put the front of a sign toward +Z.
- The generated avatar stands about 1.85 m tall. Its head takes roughly a quarter of its height. The design grid has 26 cells per metre, with a 12 × 12 × 11 cell head and 4–5 cell arms. Aim for the same strong outlines and visible cuffs when designing outfits. Use the [humanoid rig](HUMANOID.md) for custom animated people.
- Try a counter 1 m high, a clear doorway 1.5 m wide by 2.5 m tall, and a light above the doorway. Test them beside the avatar. A useful prop should read from the back, the side and the approach.
- A pack's voxel `unit` means **cells per metre**. Try 4 for buildings, 8 for furniture and 16 for small fittings. Anchor a floor prop at the centre of its footprint. Pack voxel placements are centred at the foot. Imported GLBs retain their authored pivot. Apply scale and rotation on export and embed textures and buffers.
- Client scenery `scale` means **metres per cell**. A pack at `unit: 8` corresponds to scenery at `scale: 0.125`. Scenery yaw is in radians. Studio scene yaw is in degrees.

Start with one recognizable mass, then cut into the outline. Give a roof a one-cell overhang, a window a recess and a lamp a cap. Use `base` for large surfaces, `dark` for structure, `trim` for a coloured band and `accent` for one point of focus. Keep a strong value difference between the route and the background. Repeat the same symbol on the outfit, the sign and the destination.

## Add microvoxel scenery

Sky Obby uses the metre grid for footing and a 32-cell grid for things you see up close. Keep the landing surface clear. Place the fine detail on objects like a lantern housing, a wicker basket or the edge of a planted island.

```ts
import { Micro, MicroModel } from '@platform/art';
import type { Client } from '@platform/client';

async function addLamp(client: Client) {
  const model: MicroModel = Micro.lantern();
  const lamp = await client.scene.sculpt(model);
  if (!lamp) return;
  lamp.node.position.set(4.5, 81, 4.5);
  client.scene.add(lamp.node);
  return lamp;
}
```

For an original design, start with `new MicroModel()`. Call `box(x, y, z, width, height, depth, rgb, glow)` in metres. Each box rises from its base at `y`, centred on `(x, z)`. Use a colour like `0x105f77` and an optional glow from 0 to 1. The builder snaps the six planes to the grid, lets later boxes paint over earlier ones and merges exposed faces. Use `line` for stepped spars and branches. Split large assemblies into parts before compiling them.

`Micro.tree` takes `'spring'`, `'maple'`, `'blossom'` or `'pine'`. Each has its own branch structure. Pass `false` as the second argument for a lighter distant model with the same main branches. Plant ferns, moss, flowers and trailing vines in one mesh using `new Micro.Garden(model, seed)`. Keep patches of open ground between them.

`Micro.balloon`, `Micro.windmill`, `Micro.sails`, `Micro.gull` and `Micro.cloud` share the same metre scale. Balloons also accept `false` for a distant model. Pass `{ castShadow: false }` as the second argument to `client.scene.sculpt` to omit the shadow pass for an inlay or distant silhouette.

For a route or a whole scene, put a `sculptures` kit in the client kit list. Give copies of one design the same name. Its builders run on demand, and the shared worker compiles the geometry. The kit adjusts detail distance for graphics settings, shares buffers, skips scenery beyond the fog and releases unused meshes. Substitute your own builders for either model.

```ts
import { Micro } from '@platform/art';
import { sculptures } from '@platform/client/kits';

const grove = sculptures('orchard', [4, 12, 20].map(x => ({
  name: 'crabapple', x, y: 80, z: 6, detail: 16, range: 90,
  make: () => Micro.tree('blossom'),
  distant: () => Micro.tree('blossom', false),
})));
```

Add `motion: 'turn'` for a mill rotor, `'bob'` for a balloon, or `motion(client, node, placement)` for your own animation. The [Skyship harbor](../src/games/skyship/client/harbor.ts) uses all three. Keep the movement close to the placement, which determines when the kit loads it.

For moving platforms, the [Skyship client](../src/games/skyship/client/flights.ts) uses `Micro.airship({ fabric: 'lagoon' })`, `Micro.airshipWheel()` and `Micro.airshipRotor()`. The hull has a main deck at y = 0, a roof at y = 4 and a bow pointing toward −Z. Choose `sunrise`, `lagoon` or `indigo` fabric and use `detail: false` to make a cheaper silhouette. Give a replicated prop a matching `skin` name and register its compiled mesh with `mesh.asProp(name)`. The prop still supplies the shape people stand on.

These are visual details. Keep collision in the game's blocks. For platforms that can disappear, put markings directly on the block texture so they disappear too.

For repeated lamps use `lamp.instance()` and add each copy to `client.scene`. Keep a simpler `Micro.lantern(false)` on hand for distant copies. Multiply a model's usual detail distance by `client.camera.detailScale` to respect a player's graphics settings. Keep the same pivot, glow and silhouette at each distance. See [the mesh API](PLATFORM.md) for copying, hiding and releasing models.

## Check contact in first person

Keep the silhouette and the point of contact readable at playing size. For a lantern, leave roughly 0.27 m of straight grip with a diameter of about 0.08 m at final scale. Put the centre of the handle on the Y axis, or mark the contact with a GLB empty named `grip`. Try the [open palm](HANDS.md) for objects that sit on a base. In `Scene → Hand props` check both a bare hand and a padded glove at rest and during a stride. Leave the centre of the screen free.

## Design an original model

For a dockside lamp, try a painted navy plinth (`#192d52`), an ivory cap (`#fffefa`) and a brass band (`#f7a942`). Give the post a square cross-section and bevel the corners. Make the top wider than the post so the silhouette reads from across the dock. Echo the brass in one large latch, then check that the lamp is distinct from a collectible when seen in shadow. These colours and shapes are suggestions. GLBs keep their own materials.

Use your usual modelling tool or adapt the [animated GLB example](ASSETS.md#create-a-glb-from-code). Set the origin where the model should meet the floor. Export a self-contained binary glTF 2.0 file with textures embedded. Use standard metallic-roughness materials and opaque or cutout surfaces for a predictable result. Gameplay uses world lighting and alpha cutouts, so translucent surfaces can look different from the Studio viewer. For compressed geometry use Meshopt. Check the model in play.

A prompt for a local assistant could be as simple as this.

> Read the Blockyard style guide and GLB example through MCP. Design an original 1.5 m dock light with a square navy body, an ivory roof and a brass latch. Keep the brass visible from the approach and give the rear its own vent. Leave the bottom centre at the origin. Export a self-contained GLB and package it locally with the upload helper. Keep the model bytes out of chat. Show me a Studio preview next to my avatar before publishing anything.

## Make a playable checkpoint

These four files form a complete small game. In a new draft, keep the ID assigned to your project. For an existing game, merge the relevant pieces into its current definitions.

### meta.ts

Dress the player's own character with `uniform`. The face, hair and build carry over. The first-person hands and the other players' gloves share their colours.

```ts
import { defineMeta } from '@platform';

export default defineMeta({
  id: 'wing-walk',
  title: 'Wing Walk',
  accent: '#ffd36b',
  uniform: {
    top: 'track', topColor: '#157c98', emblem: 'wings',
    accent: '#ffd36b', trim: '#fff6dc', gloves: 'padded', gloveColor: '#112943',
  },
});
```

### shared.ts

Use a single palette for materials, lighting and the HUD. A timber path leads to an enamel marker with the same wings as the player's jacket.

```ts
import { Blueprint, defineShared } from '@platform';
import { artDirection } from '@platform/art';
import meta from './meta';

export const art = artDirection('Harbor', { base: '#e1a65e' });
const pier = new Blueprint({ x: -1, y: 69, z: -2 }, { x: 3, y: 4, z: 11 });
pier.fill({ x: -1, y: 69, z: -2 }, { x: 1, y: 69, z: 8 }, 'deck');
pier.fill({ x: -1, y: 69, z: 0 }, { x: 1, y: 69, z: 0 }, 'stripe');
pier.fill({ x: -1, y: 70, z: -2 }, { x: 1, y: 72, z: -2 }, 'board');

export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void', ground: { y: 69 }, structures: [pier],
    spawn: { x: 0.5, y: 70, z: 7.5 }, time: 0.55, lighting: art.lighting,
  },
  blocks: {
    deck: { texture: art.tile('timber', 'base') },
    stripe: { texture: art.tile('enamel', 'trim', 'wings') },
    board: { texture: art.tile('canvas', 'trim') },
  },
  hud: { hotbar: false, theme: art.theme() },
});
```

### client.ts

Mount a raised badge on the sign. The wall's front face is at `z = -1`. The badge starts just in front of it. The badge is decorative and the wall provides collision.

```ts
import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds } from '@platform/client/kits';
import { art, shared } from './shared';

export default defineClient(shared, {
  kits: [...sounds.standard(), ...firstPerson.standard(), figures.humanoid()],
  scenery: [{
    ...art.badge('wings'),
    scale: 0.2,
    placements: [{ x: 0.5, y: 71.5, z: -0.99 }],
  }],
});
```

### server.ts

Trigger a short burst once per arrival. Leaving the stripe lets a player try again.

```ts
import { defineServer } from '@platform';
import { art, shared } from './shared';

const onStripe = new Set<string>();
export default defineServer(shared, {
  setup(game) {
    game.events.on('playerLeave', ({ player }) => onStripe.delete(player.id));
  },
  start(game) {
    onStripe.clear();
    game.hud.objective('Walk to the wings');
  },
  update(game) {
    for (const player of game.players) {
      const { x, y, z } = player.position;
      if (x < -1 || x >= 2 || z < 0 || z >= 1 || Math.abs(y - 70) > 0.1) {
        onStripe.delete(player.id);
      } else if (!onStripe.has(player.id)) {
        onStripe.add(player.id);
        player.hud.banner('Arrived!');
        game.fx.burst({ x, y: y + 0.4, z }, art.bursts.checkpoint);
      }
    }
  },
});
```

## Choose a finish and customize it

`artDirection(finish, overrides)` comes from `@platform/art`. Choose `Orchard` (default), `Coast`, `Ember`, `Midnight`, `Alpine`, `Garden`, `Harbor` or `Festival`. The names match scene finishes. Their world colours allow for sunlight, shade and readability. Pack material roles select actual blocks, while art colours are `#rrggbb` values.

| Part | Choices |
| --- | --- |
| `art.colors` | Override `ink`, `base`, `trim`, `metal`, `foliage`, `light` or `accent` in the second argument. |
| `art.tile(surface, tone, motif)` | Choose `paver`, `timber`, `enamel`, `lamp`, `canvas`, `leaves` or `gem`. Tone is a palette key or `#rrggbb`, default `base`. Optional motifs are `wings`, `heart`, `flower` or `star`. |
| `art.badge(motif, blocks)` | Returns a 12 × 10 × 3 cell blueprint and a pivot at the centre of its back. The optional `frame`, `face` and `center` overrides take **block names**. |
| `art.lighting` | Use in `world.lighting`. Override `sunlight` and `skylight` with `#rrggbb` tints, `haze` with a density multiplier from 0 to 3 or `cloudCover` with 0 to 1. White tints are neutral. Omit `cloudCover` for changing weather. |
| `world.lighting.backdrop` | Choose `'alpine'`, `'hills'` or `'mesa'` for distant scenery. The ridges stay level as the camera turns and take their light from the sky and sun. Omit this option for an open horizon. For walkable land, build terrain or place structures. |
| `art.theme(options)` | Takes ordinary `HudTheme` options. `colors` merges into the preset. Your `css` follows the shared rules. |
| `art.bursts` | Use `collect`, `launch` or `checkpoint` with `game.fx.burst` or `client.fx.burst`. Pick one side for a given event. |

A lamp texture paints the lens. To illuminate a room, give the block `light`, for example `{ texture: art.tile('lamp', 'metal'), light: 11, glow: 0.6 }`. Use light sparingly near route markers. Pair a colour with a shape so a player can recognize a target in shadow or with bloom off.

For a team or role, call `player.setUniform({ neckwear: 'scarf', trim: '#ffd36b' })` and clear it with `player.setUniform(null)`. For an NPC, try `Models.character({ top: 'camp', hat: 'brim' })`. See [Dressing the player](PLATFORM.md#dressing-the-player) for the Locker and wearable rewards.

## Dress a team or build an arena

Use [Team outfits and player cards](TEAMS.md) to keep each player's own face
and hair under a custom jersey. The guide also covers spectator tiles, a camera
that follows the play on phones and desktops, and contact shadows for flat floors.

## Check cost where people will play

These are starting targets for a browser game. Measure with your own scene and device.

- For a prop repeated dozens of times, try a few hundred triangles and one material. For a close-up character, start around 8,000 triangles and aim near 1,500 in the distance. Generated avatars switch to the distant mesh beyond 23 m and back inside 19 m. Test imported models separately. Budget by visible copies, material draws and shadow passes.
- Let a silhouette carry the object at distance. Paint rivets and stitching on the surface. Use a mesh for anything that changes the outline. Share one palette instance so repeated tile recipes share texture layers.
- Group repeated flowers, trims or badges in one `scenery` entry with many `placements`. Give small details a short `distance`, such as 24 m. Nearby scenery is batched. Trigger effects on events and keep idle frames quiet.
- Check a phone viewport and performance mode with shadows, clouds and bloom off. With F3 open, compare triangles, draw calls and frame rate from the same camera after loading. Then run through the busiest area. Check the first-person hand, the route ahead and the HUD together.

## Brief for a local model

> Read this art guide and the Harbor asset example. Make a private draft of a pier checkpoint using my avatar with a teal jacket and a wing emblem. Use the same wings on a raised sign and a single deck stripe. Add two dock lights at the edges, leaving the walkway clear. Keep the asset IDs stable. Preview each light from the front and back, check sizes beside the player, and inspect the route with shadows off. Preserve existing objects and rules. Return the draft preview and a short list of what you tested.

See [Asset packs](ASSETS.md) for `asset_pack_guide`, `preview_asset_pack` and installing model files. See [Remote editing](REMOTE.md) for connecting a local assistant.
