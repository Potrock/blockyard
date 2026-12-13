# Hands and props

The shared first-person kit uses the player's skin tone, sleeves and gloves. The wardrobe's First person tab previews the same animated mesh. A game can dress the shared avatar with `uniform`. Custom rigs keep their own grip points.

## Try a prop without a project

Open **Connect MCP → Art → Design a prop**. Under the prompt, choose the lantern for a closed grip or the parcel for two open palms. Each link opens a new tab. Try running, swap gloves or choose **Avatar preview → Hand detail** to look underneath.

An assistant can share the same link from the `open` field of `asset_pack_guide({example: "pocket"})` or `asset_pack_guide({example: "parcel"})`. The examples use built-in art. The link carries no game, account or private upload. **Cancel** leaves your drafts alone. **Create local game** starts a separate treasure hunt on this device with the fitted prop.

## Fit an uploaded prop

1. In **Scene → Asset packs**, import a self-contained GLB or voxel recipe. Click **Try in hand** on the asset card. This works on a local file before upload. To try a sample instead, open **Scene → Hand props** in an empty project and choose **Try the lantern**.
2. Choose a hand. The library preview picks a free one if possible. Switch sides to compare, or cancel to leave the project unchanged. **Grip** closes around the local Y axis. **Open palm** supports a small object from below. **Both hands** supports one wide load with two level palms. **Wrist** follows the sleeve and **Hand accessory** follows the moving hand. These two accessories stay visible while an inventory item replaces a grip or open palm.
3. An asset can come with a saved fit. Otherwise Studio estimates one using its size and any empty GLB node named `grip`. Use **Fit to hand** to estimate again for the selected mount. Drag the coloured axis labels or use the arrow keys for precise adjustments. **Model rotation** turns just the object. **Grip angle** tilts the hand and object together.
4. Check **Run**, **Jump**, **Portrait preview** and different gloves. These controls only change the preview. **Copy hand settings** copies the complete `hands` list for MCP.
5. **Install pack & apply** saves the asset and placement together in your game. For a reusable starting pose instead, choose **Save fit to pack**, then export or upload the pack. This stores the contact on the asset without tying it to a particular hand, avatar or finish. **Clear pack fit** removes the suggestion. Updates leave existing game placements alone.

Open **Scene → Hand props** to adjust both hands together. In a remote scene use **Save & reload** to build the game. The generated `client.ts` and ZIP keep your choices. A held GLB uses its rest pose independently of its world animation.

**Keep contact while scaling** adjusts the offset of a grip or open palm as you resize the item. Turn the link off to adjust size alone. Click **Avatar preview** and choose **Hand detail**. Drag the figure or use the arrow keys to inspect the grip from the side or below. Press **Home** to reset the angle. This view shows the props you are fitting, including private ones.

Turn on **Show on avatar** for each item other players should see. In the game this is opt-in per placement. An inventory item or a ride takes precedence. A shared quest prop replaces the usual accessory on that hand until stowed. During private quests, other players keep seeing the usual accessory.

### One object on both palms

Try **Scene → Asset packs → Sky post → Try in hand**. Check the parcel while running and from the side in **Avatar preview**. For your own GLB or voxel asset, choose **Both hands** and turn its longest edge across the screen with **Model rotation**. Click **Fit to hand** to centre the base between the palms. Adjust **Palms (cm)** for a narrower grip. With **Keep contact while scaling** enabled, the spacing follows the width as you resize.

Studio checks the underside of the model at each palm centre. Use **Adjust height** to close a vertical gap, or keep the offset for an intentional effect. If one palm misses, try a smaller spacing or move the model along X or Z. A sloping base may need a change to **Model rotation**. Check **Hand detail** from below, especially for thin, hollow or transparent props.

The hand tab chooses which quest slot stores the load. The same pose works from either tab. Applying a two-hand fit replaces both current props. During a trial you can switch back to a single palm to recover the other fit, or cancel to leave both untouched.

### Through MCP

Call `asset_pack_guide` with `{"example":"pocket"}` and pass the returned `pack` directly to `preview_hands` alongside the fields below. You can also send a new pack with your own GLB or design. A trial returns `saved: false` and leaves your shelf and games untouched. Include `packRevision` if the proposal contains `@` references to your stored models.

Once you like the result, save the pack privately with `upload_asset_pack`. To preview the saved copy, omit `pack` and send just the fields below. To use installed art and a game's uniform instead, add `game`.

```json
{
  "pose": "all",
  "hands": [{ "hand": "right", "asset": "pocket/beacon Harbor" }]
}
```

Inspect the image and the per-pose `frames`. Each reports the visible percentage of the screen, whether the item extends outside the frame and whether it covers the centre. For a phone, set `portrait` to `true`. Set `time` in seconds to sample another point in the motion. For measurements alone, set `image` to `false`. The offline render uses the same camera and placements as Studio with simplified lighting and a plain background.

Omitting `mount` uses the pack's `handFit` if present, otherwise an estimate. Supply only a `scale` override to keep a grip or support point in place. An explicit `offset` takes precedence. Set `fit` to `true` to skip saved defaults and estimate scale and offset again. Provide a mount and your transforms to check a specific placement.

For a wide prop, ask for `asset_pack_guide({"example":"parcel"})` and pass its `pack` to `preview_hands` with these options. Swap in your own pack and key to fit a different asset.

```json
{
  "pose": "all",
  "fit": true,
  "hands": [{ "hand": "right", "asset": "post/parcel Harbor", "mount": "both", "share": true }]
}
```

Send **one** entry. The returned `span` is the distance between contacts in metres (0.16–0.44). For exact adjustments, reuse the returned `hands` with `fit` off. Change `span` to move the palms, `offset` to slide the load or `rotation` to turn it. Leave `angle` at zero to keep the palms level. After installing the pack, pass the reviewed list to `configure_hands` with the game's current `revision`. A quest can put the load away from either slot. A later **Carry prop** action on either side replaces it.

For an open palm or a two-hand fit, inspect `assets[].contact.gapMm`. A positive number means the mesh sits above that palm, a negative number means it extends below it and `null` means there was no surface at the sample point. When both sides agree, `contact.offsetY` can suggest an absolute replacement for `hands[i].offset[1]` in texels. Preview again before saving. This check samples the model triangles at rest and ignores texture transparency.

To reuse a contact on other projects, optionally call `save_hand_fit` with the latest private `packRevision` and the placement minus `asset`, `hand` and `share`. You can also supply `handFit` directly on an item in `assets` or `models` when uploading a pack. The source GLB stays intact.

```json
{
  "pack": "pocket",
  "id": "beacon",
  "packRevision": "<current pack revision>",
  "fit": { "mount": "handle", "scale": 0.393, "offset": [0, 1.902, 0] }
}
```

Use `"fit": null` to remove a default. Use `install_asset_pack` with the latest pack revision to install or refresh your copy. To preview the installed version, add `game` to the preview call. With `game` alone you see the current game placements. Include any other props you want to keep in the complete list for `configure_hands`. Use the latest game revision returned by the preview or `read_scene`.

```json
{
  "game": "lantern-run",
  "revision": "<current game revision>",
  "hands": [
    { "hand": "right", "mount": "handle", "asset": "pocket/beacon Harbor", "scale": 0.393, "offset": [0, 1.902, 0], "share": true }
  ]
}
```

For a second prop with a bottom-centre origin try `{"hand":"left","mount":"support","asset":"atlas/orrery","scale":0.144}` after installing that model. Keys for voxel recipes include a finish. Keys for GLBs have no finish. The optional vectors are XYZ, with `offset` in sixteenths of a block and `rotation` and `angle` in degrees. Rotation order is YXZ. Scale is a multiplier on the original size. A recipe is centred on its bounds. A GLB uses its authored origin. Use `hands: []` to clear both. `update_scene` can save objects, packs and hands together.

Leave out `share` to keep the item local to first person. For custom games, set `share: true` on a default entry in `firstPerson.questProps`. The client registers the fitted model for player avatars without sending its geometry in player updates.

## Carry a quest prop

In **Scene → Logic**, connect the first answer of a question to **Carry prop**. Choose a model, check its pose while running and apply the fit. Near the destination, add **Put away** on the same hand. Gate delivery with a player counter if guests can decline the quest. The [air mail example](ASSETS.md#try-a-delivery-quest) includes the full conversation and a two-player test.

For MCP, use `read_scene` and add nodes like these to the graph with `set_logic`. Use `edit_prefabs` for a linked definition. The first example needs the `airmail` pack installed.

```json
[
  {
    "id": "receive", "type": "carry",
    "prop": {
      "hand": "right", "mount": "support", "asset": "airmail/letter", "scale": 0.278,
      "offset": [0.12, 0.33, -0.51], "rotation": [0, -21, 0], "angle": [25, -4, 3]
    }
  },
  { "id": "post-letter", "type": "stow", "hand": "right" }
]
```

Each player gets one temporary slot per hand. A later action replaces the previous prop on that hand. Putting it away or starting a new round restores the accessory from **Hand props**. An equipped inventory item takes priority over a grip or open-palm pose. Store quest progress separately in a counter. Exporting a prefab includes the model even if it only appears during a quest.

**Show on avatar** is off by default. Turn it on for a public handoff, as in Postbird Bay, or set `"share": true` beside `"type": "carry"` in the graph. Other players see the model on the courier's wrist. Only the Carry node ID travels with the avatar. Leave this off if the item would give away a secret choice. A private replacement or a **Put away** action clears the public slot too.

In custom games, register a model with `firstPerson.questProps` and its `ids` list. Call `player.setHandProp('right', id)` on the server to show it on the avatar and pass `null` to remove it. The owner's first-person selection is a separate `studio.hands` client message. Use the shared humanoid kit for open palms and upright handles. Loose accessories follow the animated wrist.

## Try a held prop

A small prop can be entirely client-side. Put its attachment after the hand kit in `client.ts`. This lantern has a short handle centred on the origin, one block divided into 16 texels, with +Y pointing up the handle. Its bulb sits above the fingers. Each box is filled at quarter-texel resolution. Put the model outside the frame loop.

```ts
import { defineClient } from '@platform/client';
import { firstPerson, figures } from '@platform/client/kits';
import { shared } from './shared';

const lantern = firstPerson.attachment({
  boxes: [
    { from: [-.6, -2.5, -.6], to: [.6, 2.5, .6], color: '#824327' },
    { from: [-1.4, 2.2, -1.4], to: [1.4, 2.7, 1.4], color: '#255661' },
    { from: [-1, 2.7, -1], to: [1, 5, 1], color: '#ffbc44', glow: true },
    { from: [-1.4, 5, -1.4], to: [1.4, 5.6, 1.4], color: '#255661' },
  ],
}, { mount: 'handle', hand: 'right', angle: [-12, 0, 6] });

export default defineClient(shared, {
  kits: [...firstPerson.standard(), figures.humanoid(), lantern],
});
```

Set `lantern.visible` or supply `show(client)` to change when it appears. A handle steps aside for the selected inventory item. For persistent accessories, choose `mount: 'wrist'` to follow the sleeve or `mount: 'palm'` to follow the hand. Set `pivot` to the local model point to put at the hand, in unscaled texels. Use `offset` in texels, `rotation` in degrees and `scale` to fit. Set `hand: 'left'` for the other side. For your own artwork, pass a held model spec in place of the boxes, for example `{ parts: [], gltf: { url } }`. The model keeps its own materials.

## Carry an inventory item

An ordinary sprite rests on the palm. Transparent padding around its artwork does not count toward its size. For a handle, keep a custom `grip` or set `hold.carry` to `'grip'`. For an upright GLB, set it to `'support'`. This fits the base of the mesh to the pads and scales its longest side to about a third of a block. Use `hold.scale` to adjust that fit. Left-hand poses and imported characters keep their authored transforms.

A single painted model works on the ground, in a player's hand and in the short pickup animation. For example, inside `client.ts` you can write

```ts
import { HeldModels } from '@platform';
import { collectible } from '@platform/art';
import { defineClient } from '@platform/client';
import { figures, firstPerson } from '@platform/client/kits';
import { shared } from './shared';

const heart = HeldModels.painted(collectible('heart'));
export default defineClient(shared, {
  kits: [...firstPerson.standard({ reward: { model: heart } }), figures.humanoid()],
  setup(client) {
    client.items.look('heart', { icon: 'heart', hold: { model: heart } });
  },
});
```

When a server-side `onPickup(game, count, player)` scores a token immediately, call `player.viewModel.play('reward')` and return `true`. On an empty hand the player briefly lifts and pockets it. For an item the player keeps, use the normal inventory flow. The game decides when the item is consumed.

Try `heart`, `apple`, `gold`, `iron`, `diamond` or `emerald`. A second argument to `collectible` can supply six hex colours from shadow to highlight. To use your own model, replace `collectible('heart')` with `{ boxes: [...] }` as in the lantern above. The reward animation expects the bottom centre at `[0, 0, 0]`. An optional `reward.pivot` in texels moves that point. Reuse the same recipe so pickups and the close-up share a mesh and textures.

## Direct the motion

- Free hands alternate during movement. One-handed items leave the other hand available. The shared carry pose braces a block at its actual width. Plants and narrow pieces have a separate closed grip.
- Try `player.viewModel.play('gather')`, `'place'` or `'cast'`. A custom animation key can adjust the right hand with `move`, `hand` and `curl`, and the left with `left: { move, hand, curl }`. A positive curl closes the fingers, a negative curl opens them. Keep silhouettes away from the crosshair and test a narrow viewport.
- `firstPerson.standard({ hands: 'single' })` hides the spare arm. Authored two-handed holds still get their support hand. For a custom arm, use `new firstPerson.FirstPersonKit()` in `kits` and set its `offHandVisible` after setup.
- `client.camera.take({ position, target, fov, hands: true })` keeps the first-person layer for a close shot, including from a vehicle. `client.camera.release(.35)` gives control back.

## Connect the hand to the world

To reach for a moving control, add `firstPerson.contact` after `...firstPerson.standard()` in the client kit list. For a wheel, send its prop ID and the pilot's player ID when control changes and when someone joins. You can keep both IDs in a client variable such as `flight`.

```ts
const rim = {
  left: { x: -.47, y: .17, z: .06 },
  right: { x: .47, y: .17, z: .06 },
};
const steer = firstPerson.contact((client, hand) => {
  if (!flight?.pilot || client.me.id !== flight.pilot) return null;
  const at = client.scene.propPoint(flight.wheel, rim[hand]);
  return at ? { at, open: .22 } : null;
});
```

Return `null` for either hand to release it. Hands ease onto the handle and give way to held items or to the usual pose when the target leaves view. `open` ranges from 0 for closed fingers to 1 for relaxed. Optional `rotation` is a quaternion in view space. `palm` is the contact offset from the wrist in metres before scaling. The default is `[0, -.135, .076]`. `depth` controls apparent distance in the hand layer. Check both portrait and landscape views and turn far enough to put the target behind the player.

For the crew's view, use `figures.humanoid({ action })` with the same pair of targets in figure space. Set `planted: true` when the deck carries a stationary player. See [the complete wheel example](../src/games/skyship/client/flights.ts).

In the client's `late` callback, `lantern.point(x, y, z, out)` gives a model point in the view layer or null while hidden. Send a spawned prop's `id` from the server. On the client, `client.scene.propPoint(id, offset, out)` follows its interpolated pose. `client.view.project(worldPoint, depth, out)` maps that point through the world and hand lenses onto the same sightline. Use a positive depth in blocks.

Create a line once with `const cord = client.view.line('#ffefc2', .003)` and add `cord.node` to `client.view.root`. Each frame call `cord.between(start, end, sag)` or hide `cord.node.visible` when either end is missing. Positive sag lowers the centre in blocks. Thickness is a fraction of the viewport height. A line is a single strip, 24 triangles.

The lower-level `client.view.model(spec)` returns a node, or null while a model file loads. Add it under the layer and place it yourself. Call `client.view.free(node)` once at teardown for both lines and custom nodes. Attachments registered as kits clean themselves up. For multiplayer, share a gameplay event or world prop separately so other players see it.

For performance, keep painted props small. A recipe can use 1–256 boxes with coordinates from −127 to 127 texels and up to 262,144 quarter-texel cells in total, counting overlaps. A kit only bakes a painted prop at setup. Use the viewer to compare both hands and test the transitions between items.
