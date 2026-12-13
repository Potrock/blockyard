# Designing a short game

Open **Studio → Game → Edit course**, or **Scene → Edit course** in a hosted draft. Drag the numbered markers to move an objective. Use the arrow keys or the tile fields for precision. The blue marker is the starting tile. A jump or gate stays on its row so the next one remains reachable. Preview the game to check any objects you add along the route.

Choose the meadow, sunset or midnight theme and change individual colours or the time of day. **Full** includes the surrounding landscape. **Course only** keeps the nearby decorations. **Tiles only** keeps the playable geometry and your scene objects. Import your own art or change the scripts freely.

## Work through MCP

These tools apply to new `hunt`, `jumps`, `sprint` and `rover` games. Island adventures use `configure_islands`. Start with a description or an explicit template.

```json
{"template":"jumps","title":"Aurora Crossing","course":{"count":6,"theme":"midnight","palette":{"edge":"#8cf6ec","paint":"#863eeb"}}}
```

1. Call `create_game` with those arguments. Use its returned game ID and revision. The playable preview is hosted as soon as the build and simulation pass.
2. Call `read_scene` with the game ID. It includes the resolved `points`, any authored overrides in `settings.course` and whether `courseEditable` is true. Coordinates are integer tile indices. Add 0.5 to X and Z for the centre, and place feet at Y = 70.
3. Call `configure_course` with the game, revision and just the course fields to change. For example, to move all the platforms and remove the background, use the following object for `course`.

```json
{"scenery":"course","points":[{"x":0,"z":-5},{"x":2,"z":-10},{"x":2,"z":-15},{"x":0,"z":-20},{"x":-2,"z":-25},{"x":-1,"z":-30}]}
```

4. Call `inspect_world` and `playtest_game` with the new revision. Use `capture_preview` when the creator has enabled capture. A passing build updates the preview and preserves your custom frame loop. Give the creator the play and Studio links. Publication is a separate choice.

Omitted fields keep their values. `points` replaces the complete route and sets the count. Changing `count` without points regenerates the path. Use `points: null` to return to the generated layout. Choose 4 to 16 points. The route editor checks the base geometry, so test manually placed obstacles separately.

| Template | Tile positions |
| --- | --- |
| hunt | X −8 to 8, Z −16 to 0. Leave trees, pillars and the start clear. |
| rover | X −9 to 9, Z −18 to 1. Start away from the remote. Removing all remote cars gives an on-foot race. |
| jumps | X −4 to 4. Z = −5 × point number starting at 1. Move at most two lanes at a time from X = 0. |
| sprint | X −6 to 6. Z = −6 × point number. Move at most four lanes at a time from X = 0. |

`theme` is `meadow`, `canyon` or `midnight`. Set `time` from 0 to 1, where 0.25 is sunrise and 0.5 is noon. Use `null` to restore theme time. For `scenery` choose `full`, `course` or `none`. A `palette` replaces earlier colour overrides. Use six-digit hex strings for any of `paint`, `ink`, `hull`, `light`, `gold`, `edge`, `tile`, `stone`, `field`, `leaf` and `bloom`. Use `null` for the theme palette.

## Build your own

Use `coursePlan(kind, count, theme, options)` and `courseWorld(meta, plan)` from `@platform/art` to build the tiles and shared definition. Use `courseRun(plan)` from `@platform/kits` for server progress and best times. The generated `server.ts` shows its lifecycle. Use the same plan with `courseView` and `courseHud` from `@platform/client/kits`. Remove or replace either kit independently. The scene also supports `roverView()` for an optional chase camera.

```ts
import { courseScenery, MicroModel } from '@platform/art';
import { courseView } from '@platform/client/kits';

const props = courseScenery(plan, {
  flag(colors) {
    const model = new MicroModel(16);
    model.box(0, 0, 0, .15, 4, .15, colors.ink);
    model.box(.64, 3, 0, 1.2, .85, .08, colors.paint);
    return model;
  },
});
const scenery = courseView(plan, props);
```

A prop uses metres. Its origin is at the centre of its foot. Boxes start at Y and are centred on X and Z. Entries sharing a name reuse one mesh. For a standalone sculpture, call `await client.scene.sculpt(model)` from an async helper, check for null after leaving a game, then `client.scene.add(mesh.node)`. Make copies with `mesh.instance()`. `mesh.dispose()` removes a copy and releases buffers when the last one is gone. The platform also releases them on exit.

Saving a route updates the map and settings together. Custom live rules, imported models and first-person attachments remain intact. If the shared map is already hand-edited, use `read_file` and `edit_file`. Older games continue to use their original layout and generator.
