# Give players something they can wear in another game

Start with **Postbird Bay**. The satchel that players earn for delivering the mail is an ordinary design in its Airmail pack. You can use your own art and colours. These suggestions are optional.

In a new game the crown's gems and the compass backpack pick up the theme colour. Existing games keep the artwork they shipped with. You can use your own colours in a model design.

## Fit an item in Studio

1. Open **Scene → Locker reward** or **Outfit → Choose reward**. Choose a title, crown, backpack, or a design you installed in [Asset packs](ASSETS.md).
2. For a custom piece pick **Hat** or **Back**. Drag on the avatar to turn it. Try the side view before adjusting position. Positive Y lifts the piece. Positive Z moves it away from the player's face or back. **Reset fit** restores the size, position and turn.
3. Choose **Keep** for a narrow headband or **Tuck** for a closed hat. Switch between slim, broad and heavy bodies, then try a gesture. **Detail** zooms in. **Distant** shows the simpler version other players see across a room. The triangle count in the corner covers the accessory alone.
4. Click **Apply**. In Live Studio save the change. Play the game and check the completion condition. A private preview lets you test the award without adding anything to an account.

Signed-in players keep rewards earned in a released game. They can equip an item in the Locker, then wear it over a different game's uniform if the new game allows that slot. Trying on a locked item never equips it. A guest can preview items.

Starting with an imported GLB? In **Asset packs** choose [Voxel copy](MODELS.md#make-a-voxel-copy), then **Edit copy → Add to pack**. On the new card choose **Fit reward**. Preview the item on your character. **Install pack & apply** saves the pack and the selected reward together. Cancel leaves your project alone. The original GLB remains usable in the world.

## Ask a connected coding assistant

> Open my Postbird draft. Fit the satchel slightly lower. Show it from behind and in profile on two builds, then show me the distant version. Keep the colours and the owl animation. Save the fit after I choose it.

Call `read_scene` for installed keys and the revision. Call `preview_reward` with just `game` to inspect the saved item. To try a change without writing, send a complete proposed fit. Replace `postbird-bay` with your draft ID.

```json
{
  "game": "postbird-bay",
  "build": "heavy",
  "view": "back",
  "pose": "wave",
  "reward": {
    "slot": "back",
    "asset": "airmail/satchel",
    "name": "Sky Post Satchel",
    "size": 9.5,
    "offset": [0, -0.75, 0],
    "turn": 0
  }
}
```

Use `view: "side"` for clearance, `ownClothes: true` to remove the uniform or `distant: true` for the compact mesh. The image response includes `itemTriangles` and `itemTextureBytes` for the item alone. Texture bytes count raw albedo and mask pixels before GPU allocation. Use `image: false` for metadata alone.

Save with `configure_reward` using `game`, the current `revision` and `reward`. Pass the same object to `update_scene` alongside related scene changes, or put it in `studio_propose` under `scene.reward` for review. Keep the returned revision. A save builds a live draft. Publishing is separate.

- For the built-in options, `reward` is `"title"`, `"crown"` or `"pack"`.
- For a custom reward use a voxel recipe such as `"quay/light Coast"` or an installed Model Studio design. The Locker stores a static copy of the rest pose. The original stays editable. Imported GLBs can be used directly in scenes, [characters](ACTORS.md) and [hands](HANDS.md).
- Size is the longest side in character texels, from 1 to 12. A head is 8 across. Hats default to 8.5 and back items to 7.5. Each offset is within ±6. Turn is 0, 90, 180 or 270 degrees. Optional `hair` is `"keep"` or `"tuck"` for hats only.
- Switch rewards before removing the source pack. If someone has edited the generated achievement or badge directly, Studio preserves their work and reports the conflict. Restore the generated fields or finish editing the reward in source.

## Draw one in TypeScript

Import `PixelModel` from `@platform`. Work in whole cells, four per character texel. The origin is the top centre of the head or the upper back between the shoulders. A pair of mirrored straps, flat brass disc and pixel emblem make a small explorer's badge.

```ts
import { PixelModel } from '@platform';

const badge = new PixelModel()
  .pair(9, -26, -1, 4, 26, 4, '#753d32', 1)
  .disc(0, -16, 2, 14, 5, '#ffca62')
  .disc(0, -16, 7, 12, 2, '#1a5670')
  .stamp(-8, -24, 9, [
    '...yy...',
    '...yy...',
    '..ywwy..',
    'yywwwwyy',
    'yywwwwyy',
    '..ywwy..',
    '...yy...',
    '...yy...',
  ], { y: '#ffba46', w: '#fff4cc' }, 1, 2)
  .build();
```

In your game's `cosmetics` use `badge: { name: 'North Star', slot: 'back', model: badge }`. Set an achievement's `reward` to `'badge'` and call `player.achieve(id)` on the server when the player completes it. You can also grant a cosmetic directly with `player.grant('badge')`. Keep the cosmetic key stable across releases.

`box` takes a lower corner, width, height, depth, colour and optional bevel. A later box paints over earlier ones. `stamp` starts at the bottom left, reads rows from the top and leaves dots or spaces blank. Fit within 256 boxes, ±508 cells from the origin and 262,144 cells of total box volume including overlaps. For distant readability try a strong outline, one large motif and fewer rounded layers. Ask MCP for `read_api` section `painted` to inspect the helper.
