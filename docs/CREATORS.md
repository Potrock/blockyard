# Make a Blockyard game

## Try the example

Open **+ Create → Example scene**. This creates a new local copy of **Lantern Square**. Try moving a stall. Select **welcome** and change the guide's greeting range. Pick **supply** to see the mass of the crate, then compare the channel on **switch** and **portcullis**.

Use **Download ZIP** for a backup. To play, sign in to a server with upload access, choose **Live → Start from local draft → Open preview**, then press **Play**. Choose an outfit. Walk straight into the crate and stop when it reaches the gold plate. The crate holds the gate open while you explore. Find the eight hearts together. Press **O** to change clothes.

- [Studio workspace, keyboard shortcuts and ZIP imports](STUDIO.md)
- [Remote file editing, team access and preview reloads](REMOTE.md)
- [Game API and local tooling](PLATFORM.md)

## Drive a circuit

In a fresh project, choose **Game → Rover relay** or type “a sunset rover relay with 8 pads” in Builder. Open the preview, stand by the rover and press **E**. Use **W** to drive forward, **S** to reverse and **A** or **D** to steer. The radar turns with the rover. Follow the gold marker. Press **R** to reset the vehicle or **E** to put down the remote. Controller players can use **X** and **Y** for the remote and reset. Removing all Remote components turns this template into a race on foot.

## Objects and components

The library combines 33 families with nine styles and eight finishes for 2,376 selectable variants. They share geometry, material palettes and the Blockyard character rig. Choose **Guide**, **Courier** or **Keeper** to place a character. Click a thumbnail to add an object. Drag to position it, then pick **+ Add component**. A scene can contain 64 objects, including up to eight characters.

| Component | Behavior and value |
| --- | --- |
| Greet | A character pauses, looks at a visible player and waves within this range in blocks. |
| Patrol | A character walks out and back over this distance. Turning the character changes the route. |
| Spin | Rotate by this many degrees per second. A negative speed reverses direction. |
| Lift | Rise this many blocks and return in four seconds. Players can ride the platform. |
| Spring | Launch a player standing on top at this upward speed. |
| Door | Open for nearby players within this range. |
| Pickup | Collect on touch. Reappear after this many seconds. |
| Plate | A player, crate or rover on the plate activates its channel. |
| Latch | Lift when any plate with this channel is active. Stay open briefly when the plate clears. |
| Pushable | A sliding rigid body with this mass. Move it by walking into it. |
| Pendulum | Suspend a body from a chain of this length in blocks. |
| Remote | A Rover with four powered wheels. Set its top speed in blocks per second. Stand within three blocks, press **E** to take the remote, steer with **WASD** or the arrow keys and press **E** again to release. |
| Decoration | Allow players to walk through the object. The numeric field is ignored. |

Pushable, Pendulum, Remote and Plate each require their own object. A spring needs a solid surface. Choose just one of Door, Lift, Latch or Plate. In code, `readScene` checks the same constraints as Studio. Component values range from 0.1 to 30 except Spin, which allows −360 to 360.

### Use the kit directly

Call `mountScene` once in `start`. The template supplies its terrain automatically. For a custom world, provide collision boxes for physics. Each row describes the minimum corner, width, height, depth and block name. Your own world must also provide the visible ground.

```ts
import { mountScene } from '@platform/kits';
import type { GameContext } from '@platform';

function buildPuzzle(game: GameContext) {
  mountScene(game, [
    { id: 'rover', asset: 'Rover Classic Festival', x: 0.5, y: 70, z: -1.6, scale: 1, yaw: 0,
      components: [{ type: 'Remote', value: 4 }] },
    { id: 'button', asset: 'Platform Petite Midnight', x: 0.5, y: 70, z: -5, scale: 0.8, yaw: 0,
      components: [{ type: 'Plate', value: 1 }] },
    { id: 'exit', asset: 'Gate Slim Festival', x: 0.5, y: 70, z: -8, scale: 1, yaw: 0,
      components: [{ type: 'Latch', value: 1 }] },
  ], [[-10, 69, -18, 21, 1, 21, 'grass_block']]);
}
```

Keep the result of `mountScene` to read the running scene. Use `scene.prop(id)` and `scene.actor(id)` to find a prop or a character, `scene.active(channel)` for the state of a plate circuit, and `scene.rovers` for the list of controllable vehicles.

Scene positions use the centre of the object's base. Yaw is in degrees and scale ranges from 0.25 to 3. Asset names combine one family, style and finish with spaces. Use `read_scene` to discover the options. `update_scene` takes the entire object list and current revision. It preserves custom code inside the marked live rule block. If setup has been rewritten, update it in source.

### Bodies, joints and vehicles

The server creates the physics world the first time a game uses `game.physics`. It steps at 60 Hz with up to six substeps per tick. Each round supports up to 512 bodies and 512 constraints. Resting bodies sleep. The visible world, player movement and this optional solver are separate. Add static collision boxes for the ground and other surfaces you need.

```ts
const physics = game.physics;
const size = { x: 0.5, y: 0.5, z: 0.5 };
const anchor = physics.body({ position: { x: 2, y: 76, z: -4 }, size });
const ball = physics.body({ position: { x: 2, y: 72, z: -4 }, size, shape: 'sphere', mass: 2 });
const links = physics.rope(anchor, ball, 8);
ball.impulse({ x: 4, y: 0, z: 0 });
```

Bodies use their centre, full dimensions and yaw in **radians**. Omit mass for a fixed body. Pass a centred `prop` to make a body visible. The rope's optional fourth argument creates a prop for each intermediate link. Call `remove()` on bodies and props you no longer need. Restart clears the round.

Use `connect` for distance, lock and motorized hinge joints. For a custom four-wheel prop, call `motorRover(game.physics, prop, position, size, yaw)` from `@platform/kits` and call `drive(throttle, turn, speed)` on its return value. The first two inputs range from −1 to 1. The chassis drives along local −Z. The kit also supplies `reset()` and `remove()`. For a predicted vehicle with a dedicated camera, see `VehicleDefinition` and `player.drive` in the [platform guide](PLATFORM.md).

## Scenery and title cameras

Studio templates put the course and its backdrop in `shared.ts`. Use `Landmarks` from `@platform` to add scenery to a game's world. Each helper returns a `Blueprint` of standard blocks. The world stamps it into chunks once. The structures are solid, so place them away from jump arcs, pickup locations and vehicle routes.

```ts
import { Landmarks } from '@platform';

const grove = { x: -22, y: 67, z: -25 };
const world = {
  terrain: 'void' as const,
  structures: [
    Landmarks.island(grove, 6),
    Landmarks.tree({ ...grove, y: grove.y + 1 }, 'blossom'),
    Landmarks.balloon({ x: 23, y: 68, z: -32 }, 'lagoon'),
  ],
  spawn: { x: -22, y: 68, z: -22 },
  showcase: { eye: { x: -12, y: 74, z: -12 }, target: { x: -24, y: 72, z: -25 }, drift: 1 },
};
```

The island's centre is its top block and its radius ranges from 3 to 10. A tree starts at the bottom of the trunk. Choose `spring`, `maple`, `blossom` or `pine` and pass `true` as the third argument to mirror the branches. Balloons start at the basket and come in `coral`, `lagoon`, `honey` and `orchid`. Ask MCP for `read_api` with section `landmarks` to see the recipes.

`world.showcase` frames the title background in walking games. Aim the camera at a landmark near spawn, leaving room on the left for the game title. For tall screens, add a `portrait` object with its own `eye` and `target`, placing the landmark in the upper third. Set `drift` to 0 for a static camera. Play starts at the usual spawn and yaw. Set `hud.hotbar` to `false` in games without inventory controls.

## Shared style and animation

In Studio's outfit editor, choose **Emblem** to give the top a cube, heart, pair of wings or compass. `auto` puts the cube on a tee and leaves other tops plain. `none` removes the mark. An outer layer covers the emblem. For the full list of clothing and colour fields, use `read_api` with section `wardrobe`.

```ts
const uniform = {
  top: 'track', topColor: '#167e93', emblem: 'wings', accent: '#ffcb54',
  gloves: 'fingerless', gloveColor: '#213554',
} as const;
```

Keep the player's underlying avatar. Set the game's `uniform` or a `wardrobe` of outfit choices. Use `player.setUniform` for temporary roles. The shared humanoid kit blends gait, landings, terrain contact and facial movement. The extra terrain checks are limited to nearby figures. Use `player.animate('point', { layer: 'upper', fade: 0.12 })` for a gesture that leaves the legs free. The scene kit uses `push` and `collect` during interactions. The outfit view previews gestures and distances.

## Community and creator credits

Open the account menu and choose **Community**. Find someone by their exact player name. Friends see a profile's achievement count and equipped cosmetics. **Share profile** allows other signed-in players to look you up. Blocking ends that friendship and removes you from a shared party.

- **Party** lists eligible games with private rooms. Invite up to three friends or use **Find match** for a two-player pairing. Searches last one minute. Party membership lasts up to four hours and resets on server restart. Open the room in a new tab. Anyone with a room link can try to join the game, even after leaving the party.
- **Join voice** is opt-in for mutual friends in a party. Keep the original tab open while you play. Use **Mute** or **Leave voice** on its microphone bar. Closing the panel keeps the call going. Voice is disabled in matchmade groups.
- **Market** uses virtual credits. Accounts start with 100. There is no payment processor or cash withdrawal. Check the item, game and total before confirming. Bought scene packs remain downloadable under **Purchases**. Import the ZIP as a separate Studio project.
- **Sell** requires ownership of an approved hosted game. List up to 16 product keys per game at 1–1,000 credits. Reuse a key to update its listing. Purchases transfer credits to the seller. An asset pack contains up to 32 validated scene objects from a Studio ZIP. Buyers get the objects without the seller's game scripts.
- A cosmetic must use a key from the game's cosmetic definitions. A pass key appears in `player.account?.passes` when the buyer joins. Check it in server logic. A listed experience requires admission for new players, with an exception for the game's owners. Delisting admission opens the game again.

## Host options

Forward GET and POST requests for `/community` (including unbuffered event streams) to the game server and set the allowed site origins. Accounts and purchases use the existing accounts database. Voice requires a secure context and microphone permission. Without ICE servers only direct peer connections are available, which may fail across networks. Optionally set `VOICE_STUN_URL` or a `VOICE_TURN_URL` and `VOICE_TURN_SECRET` pair on the game server. Relay credentials use the [coturn shared-secret convention](https://github.com/coturn/coturn/blob/master/README.turnserver) and expire after one hour. Keep the secret on the server. No relay service is included.

**Studio AI** is off by default. Set `BLOCKYARD_STUDIO_AI=1` and `AI_GATEWAY_API_KEY` on the game server to offer it to draft owners. Set `STUDIO_AI_MODEL` to the gateway model ID you want. Provider usage may cost money. The owner saves changes, enters a request in Live and clicks **Edit and test**. The service can read draft files and platform types, apply exact source edits and check the preview. Relevant material goes to the configured provider. The first write replaces the project's checkpoint. One task can use up to 12 model steps and three build attempts. The server limits tasks to one per minute per account and three concurrent tasks. Inspect the result and play it before publishing. The agent cannot publish or manage collaboration.

Studio's optional WebGPU renderer draws maps, scenes and GLB models. In games **WebGPU detail** adds a sharpening pass to WebGL2 output. WebGL2 still renders the world. Performance mode skips the extra pass. On slower devices, keep Performance mode on and use the standard renderer.

### Check your changes

Run `npm run test:headless -- tests/headless/studio.ts tests/headless/editor.ts tests/headless/studio-agent.ts tests/headless/community.ts` for the creator flow. The agent test uses scripted model responses and the normal editing and build tools. No provider key is needed.
