# Open worlds

For a new game, use `create_game` with `template: "world"`. It starts with the player's own outfit, a shared landscape, a first-person view and an exploration reward 32 blocks from spawn. You can replace the generated rules and bring your own models. No external art is required.

In Studio, choose **Game → Open world**, then **Scene → Sculpt terrain**. Use **Map** for editing and **3D** to inspect the result. Drag to orbit in 3D. Scroll or pinch to zoom. **Apply** updates the scene. In a hosted draft, **Save & reload** builds the private preview.

## Build through MCP

For example, pass this to `create_game`.

```json
{
  "game": "tide-pools",
  "title": "Tide Pools",
  "template": "world",
  "landscape": {
    "preset": "coast", "seed": 906, "theme": "meadow",
    "time": 0.34, "cycle": true, "build": true, "fly": true,
    "brushes": [
      {"tool": "level", "x": -8, "z": 8, "radius": 5, "height": 71},
      {"tool": "paint", "x": -8, "z": 8, "to": {"x": 0, "z": 1}, "radius": 1, "material": "trail"}
    ]
  }
}
```

For an existing game, call `read_scene` and check `terrainEditable`. Read `read_terrain` to see the map, resolved landmarks and settings. Use `points` for up to 128 exact samples and `image: false` for just the data. Passing a `proposal` renders the changes without saving. For example, preview this with `read_terrain`.

```json
{
  "game": "tide-pools",
  "points": [{"x": -8, "z": 8}, {"x": -5, "z": 8}],
  "proposal": {
    "brushes": [
      {"tool": "water", "x": -8, "z": 8, "radius": 2},
      {"tool": "paint", "x": -5, "z": 8, "radius": 1, "material": "paving"}
    ],
    "weather": "rain", "intensity": 43, "ambience": 50
  }
}
```

Check the proposed samples, spawn and map. Save the **same proposal object** as `landscape` with `configure_terrain({game, revision, landscape})`. Use the revision you inspected. A stale edit fails. Read the new revision and review concurrent changes before retrying. Use `update_scene` for a single edit involving terrain, objects or logic. Supplying `objects` replaces the whole object list. Check `ready` and `problems`, then playtest. Publishing is a separate decision.

The map looks north (−Z), with +X right and the origin in the middle. Both axes run from −48 to 48 inclusive. Grid lines are eight blocks apart. White marks spawn, gold marks scene objects. A sample's `y` is the **first empty block above the terrain**. Center a prop at `(x + 0.5, y, z + 0.5)`. If a sample has a `deck`, use the higher of `deck` and `y` to place a prop on the crossing. `water` is depth below sea level, Y 63. A terrain sample excludes prop geometry, walls and tree crowns. Check exact blocks in a disposable room with `inspect_world`.

To ask a local assistant for help, save first. Pick **Sample** or Alt-click to pin a tile. Copy a terrain prompt from the brush panel. Hovering elsewhere leaves the pinned coordinates intact.

## Landscape settings

Omitted fields keep their current values. Landmarks, terrain and player builds have separate lifetimes.

| Field | Options |
| --- | --- |
| `preset` | `valley` (default), `coast`, `peaks` or `flat`. Flat starts at Y 70 without generated foliage or structures. |
| `seed` | Whole number from 0 to 2147483647. The same settings reproduce the same land. |
| `theme` | `meadow`, `canyon` or `midnight`. Change time separately through MCP. |
| `foliage` | 0–100. Changes wild trees and flowers. Placed orchards remain. |
| `time`, `cycle` | Day fraction from 0 to 1. Sunrise is 0.25, noon 0.5, sunset 0.75. Enable `cycle` to advance the clock. |
| `weather` | `auto`, `clear`, `rain`, `snow`, `petals` or `fireflies`. Auto brings valley petals by day, snow in the mountains and fireflies after dark in the valley and bay. |
| `backdrop` | Set **Horizon** in Studio or pass `hills`, `alpine`, `mesa` or `open` to `configure_terrain`. New worlds use `auto` for wooded valleys, mesas in the canyon theme, snowy mountains on peaks and an open sky on coasts or flat ground. Older worlds keep their open horizon. Distant scenery follows the light and has no collision or map footprint. |
| `intensity`, `ambience` | Whole percentages for weather density and environmental sound. Zero silences that layer. |
| `spawn` | `{x,z,yaw?}` on dry land or a bridge or jetty deck. Player yaw 0 faces −Z, 90 faces −X. |
| `build`, `fly` | Allow player block edits or flight. E opens the block picker, double Space toggles flight. F controls a rover with a Remote component, R resets it. |
| `persist` | Keep player builds and signed-in player positions in the hosted public room. Private tests are temporary. Publishing can place existing builds over updated terrain. |
| `follow` | Move existing objects up or down by the change beneath them. Defaults to true, except when replacing the objects too. Set false for fixed-height platforms. |

## Sculpt

Pass `brushes` in execution order, up to 128 per edit. Each has `tool, x, z`. Add `to: {x,z}` for a stroke, `radius` from 0 to 24 (default 2), and `shape` of `circle` or `square`. A radius of zero edits one column or a narrow line.

- `raise` and `lower` change height by `amount`, 1–12, default 1. `smooth` averages the neighboring heights. `level` uses `height` or the first tile's height. All heights are whole numbers from 52 to 99.
- `water` excavates to Y 60 with a sand bed by default. Set `height` between 52 and 62 for a different depth. The engine supplies the water.
- `paint` requires `material`. Choose `turf`, `fern`, `sand`, `clay`, `stone`, `snow`, `trail`, `paving` or `timber`. You may also specify `material` while sculpting. Painting, leveling or digging water clears foliage.
- `clear` removes vegetation. `restore` restores original generation for the brushed columns. Neither takes a material.

In Studio use Shift-drag to pan, [ and ] to resize and F to fit. Each drag is one undo step. Pin a tile to pick up its height and material. **Spawn** sets the player start and **Facing** turns the arrow. Move spawn before digging a lake there.

Studio stores sparse row runs in `changes`, each `[x,z,length,height,material,plants]`. Runs advance in X and are ordered by Z then X without overlap. The plant flag is 0 or 1. Use `read_scene({game,includeTerrain:true})` for full row data. Omit `changes` when adding brushes. **`changes: null` resets all prior strokes**, retaining landmarks. Changing a seed or preset keeps hand-edited columns.

## Landmarks

Select **Landmarks** in the brush panel. Choose a type and tap open ground to place it. Tap a building to edit, focus, rotate, move, copy or remove it. **Restore preset** follows future preset changes. **Clear landmarks** gives you the generator without any buildings. Undo works for both choices.

With MCP, `read_terrain` returns `sites` in the same format accepted by `configure_terrain`. Copy it and change just the entries you intend to edit. Passing `sites` replaces the entire list. Use `[]` for no landmarks, `null` for preset landmarks or omit to keep the current choice. `siteDetails` reports resolved Y and X/Z footprint radii. Never send those extra fields in `sites`.

For example, this `landscape` patch puts only a hut and a jetty on a new flat world.

```json
{
  "preset": "flat",
  "sites": [
    {"id": "inn", "kind": "cabin", "x": -6, "z": -12, "yaw": 90},
    {"id": "dock", "kind": "pier", "x": 8, "z": -14, "y": 70}
  ]
}
```

Each landmark uses `id, kind, x, z` with optional `y` and `yaw`. Use 1–40 letters, digits, hyphens or underscores for a unique ID. Up to 24 footprints may fit without overlapping or crossing the map edge. Auto height uses the generated ground or sea level, whichever is higher. The generator grades a foundation before applying brush edits. Existing strokes can bury a structure or cut beneath it. Restore the affected columns or change the anchor height if needed.

| Kind | Footprint at 0° | Front or direction |
| --- | --- | --- |
| `mill` | 7 × 7 | Animated windmill, faces +Z |
| `cabin` | 9 × 9 | Walk-in cottage, entrance at +Z |
| `bridge` | 17 × 5 | Deck runs along X |
| `pier` | 5 × 13 | Land end at +Z |
| `beacon` | 5 × 5 | Lighthouse, faces +Z |
| `orchard` | 5 × 5 | Tree and flower beds |

Landmark yaw rotates the local +Z front toward +X. Use 0, 90, 180 or 270. At 90 the front faces +X. A quarter turn exchanges width and depth.

## Extend in code

`landscapePlan(options, theme)` and `landscapeWorld(meta, plan)` are available from `@platform/art`. `landscapeView(plan)` in `@platform/client/kits` handles reusable scenery, weather and sound. `mountScene(game, objects, plan.physics)` uses a single terrain height field plus simplified landmark colliders when objects need rigid-body physics. The height field describes the authored level. Runtime block edits update the voxel world but do not rebuild the rigid-body height field.

Keep manual gameplay code in `server.ts` and custom rendering in `client.ts` if you want to continue using the visual terrain editor. Direct changes to generated terrain source in `shared.ts` are protected. For other games, see [weather and spatial audio](WEATHER.md).
