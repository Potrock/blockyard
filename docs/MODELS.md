# Model Studio

Create original props and animated characters in Studio or through MCP. Export a self-contained GLB, keep the editable model inside a pack or bring in your own GLB with its original materials and animations. House colours are optional.

## In the studio

1. Open **Scene → Asset packs → New model pack** or **Models → Create a model**. Start from the koi, select **New cube** for a blank design or use **Breeze mill** to try a rotating part. On a narrow screen find examples under **Model**.
2. Drag the background to orbit. Hold Shift while dragging to pan. Zoom with the wheel or the plus and minus buttons. Click a face to select the box that painted it. Drag a coloured axis to **Move** or change **Size**. The arrow keys also adjust a focused handle. Choose any paint colour or a finish swatch.
3. Select **New part** to separate a box. In **Part**, set its parent and pivot. In **Motion**, move the playhead and drag a coloured handle in **Rotate** or **Offset**. This creates a key at that time. Click a diamond to return to a key. Play the loop before exporting.
4. Set the name, ID, scale and finish in **Model**. **GLB** downloads the model with its editable source. **JSON** lets you copy a design and paste back a revision. Import the exported GLB or model JSON through **Asset packs** to edit it later.
5. Choose **Create pack**, **Add to pack** or **Apply model**. Review the pack and choose **Add to project**, **Upload privately** or **Export**. In a live draft use **Save & reload** to build the game. The model editor keeps changes local until you choose where to save them.

### Make a voxel copy

Import a GLB in **Scene → Asset packs** and choose **Voxel copy** on its card. Drag either view to turn both models. Adjust **Cell limit** for shape and **Colour limit** for detail. Keep **Original colours** or try a material palette. The readout shows the actual dimensions, colour count and box count. Choose **Edit copy** to paint, carve or animate it. **Add to pack** gives the copy a new ID. Export or install the pack when you're ready. To try it on your character first, select **Fit reward** on the new card. Cancel at any time to leave the source alone.

The original keeps its materials, animations and placements. The copy is a still model of the active scene, sampled in the bind pose. It starts with one part. Longest side defaults to 24 cells (6–32), with up to 16 colours (1–32). Fine details can disappear. The converter may group similar shades or lower the resolution to fit 256 editable boxes. Check the metre scale in **Model** before placing.

To do this through MCP, call `preview_voxel_copy` with an existing model, for example

```json
{"game":"night-fair","pack":"museum","id":"orrery","resolution":24,"colors":16,"view":"iso"}
```

Omit `game` for a private library pack. Add `"finish":"Harbor"` to try house materials. Inspect the returned PNG, `warnings`, dimensions and `design`. Use `image:false` and `includeDesign:false` for just a size check. Previewing never saves anything.

- In a game, send `update_model` the same `game` and `pack`, the returned `revision` and `design`, and `createOnly:true`. This rejects any occupied ID. The original keeps its old key. Use the returned ID for a [Locker reward](REWARDS.md) or a new placement.
- In a private pack, send `save_model` the `pack`, `packRevision` and `design`. Keep the suggested unused ID. Installing that pack in a game is a separate choice.

Use an embedded GLB with triangle meshes (plain or Meshopt), up to 100,000 visible triangles and 2,048 nodes. For best results use simple materials and opaque colours. The copy samples vertex colours, base tints and up to eight embedded PNG, JPEG or WebP colour maps. It skips lighting, morph targets and animation. Re-export without Draco compression or sparse attributes if the converter cannot read a mesh. You can still use the original directly.

### Animate a character

Open **Asset packs → Examples → Clover’s air mail**. Choose **Edit model** under the owl and open **Motion**. Switch **Animation clip** from **Loop** to **Greet**, select the **right** wing and click a diamond to see its pose. Try **Duplicate clip** and change its name and duration. Shortening it moves its keys proportionally. **New clip** starts at rest. Add at least one key to make the clip playable.

Open **Tracks** beside the playhead to see each moving part on a separate row. Click a diamond to select the part and its pose. Drag it to a new time or focus it and use the arrow keys. Hold Alt while dragging to copy a key. Shift turns off snapping to other keys. Escape cancels a drag. Choose **Copy pose** in Motion and select another part or animation. **Paste pose** sets the pose at this time. **Mirror pose** reflects it across X, useful for matching a pair of wings.

Each timeline has its own poses. Renaming or duplicating a part carries its tracks across the timelines. Undo restores the active timeline and playhead. **JSON** opens the source editor with search, folding and formatting. Use **Copy JSON** to send a design to a local assistant.

Save the model, then use **Edit character** in the prefab to assign **Movement** and **Gestures**. To use a GLB you placed yourself, select the object and choose **Make character**. [Character setup](ACTORS.md#use-an-original-glb) covers collision bounds, routes and speech.

To try this through MCP, request `asset_pack_guide` with `{"example":"airmail"}`. Use the first model's `design` with `preview_model` and `clip:"Greet"`. After uploading the pack, try `preview_actor` with the following input. A placement in a game also needs the `game` ID.

```json
{"asset":"airmail/clover","actor":{"model":{"clips":{"wave":"Greet","walk":"Hop"}}},"pose":"wave"}
```

The main animation is `Loop`. It uses `duration` and `parts[].keys`. For more animations add `clips` next to `parts` in the design. For example, this adds a hop to the **New cube** design.

```json
{
  "clips":[
    {
      "name":"Hop","duration":0.6,
      "tracks":[{"part":"body","keys":[{"at":0},{"at":0.3,"move":[0,4,0]}]}]
    }
  ]
}
```

Use up to ten extra clips. Each name starts with a letter and takes up to 32 letters, digits, spaces, underscores or dashes. Names must be unique even when case differs. Use one track per moving part. A part without keys follows its parent at its rest angle. Empty timelines stay editable in the source. The GLB plays the first nonempty clip by default. Use the pack's animation selector to choose another one or turn autoplay off.

For an [end-to-end test](ASSETS.md#try-a-delivery-quest), the air mail example includes placement data and a two-player test plan.

### Sculpt a face

Choose **Sculpt** or press **B**. Turn on **Mirror → X** and leave **Plane** at 0. Use **Paint** to draw one eye and its twin. Switch to **Add**, pick a new colour and tap below the eyes to build a beak. **Pick** samples a colour from the model. **Erase** cuts through every layer at the selected cells.

Start each stroke on a face. Your brush stays on that plane and part, even across a gap. **Pen** draws connected strokes with a round tip. **Rectangle** and **Oval** fill an area between two corners. Press Escape before releasing to cancel. Undo reverses the whole stroke. Choose **Show editing guides** to toggle cell lines. Orbit from empty space or hold Alt while dragging the model.

## From a chat to the game

1. Call `read_model` with `{"example":"mill"}` or `{"example":"koi"}`. For a single cube use `blank`. Copy `design` and choose a new `id` and `name`. Use `read_api` section `model_studio` to see this guide.
2. Call `preview_model` with your `design` and `view` of `iso`, `front`, `back` or `side`. Read the contact sheet from left to right. For one frame supply `time` in seconds. Check the size in metres, pivots and seams. Previewing is private and leaves the library unchanged.
3. Call `save_model` with `pack` (a new pack ID), optional pack `name` and `design`. An existing private pack needs its latest `packRevision` instead of a name. Updating an existing model by ID replaces just that editable file. A voxel recipe or original GLB with the same ID is protected.
4. Use `install_asset_pack` with `game`, current game `revision`, `id` (pack ID) and the returned `packRevision`. To add a placement, include `place` with a unique object ID and the model ID. For example, `"place":[{"id":"pond","asset":"cloud-koi","x":3,"y":70,"z":-4}]`. Existing placements retain their keys. Check the hosted preview before publishing.
5. To edit the same model later, call `read_model` with `pack` and `id`. Pass the new design and library revision to `save_model`. Installing the new pack revision into the draft is a separate step. Library saves never silently change games.

For quick changes to an existing game, include `game` in `read_model` with the pack and model IDs. Check the returned placement IDs. Use `update_model` with `game`, `revision`, `pack` and the edited `design`. This edits all placements of that model in the draft, leaving the private library and other games unchanged.

**Ask via MCP** in the editor copies a request with your exact selection, including a part, box and playhead time. For a saved live model it includes the game and revision. For an unsaved or local design it copies the design and asks for revised JSON. Paste the request into your connected assistant when you want to send it.

### Edit cells over MCP

Try this input to `preview_model`. It paints eyes on a cube, adds a beak, then carves a notch in the top. The response includes a PNG, `changedCells` summed over strokes, and the revised `design`. Use that design in the next preview or when saving.

```json
{
  "example":"blank","view":"iso",
  "sculpt":[
    {"part":"body","tool":"paint","paint":"shadow","from":[1,5,3],"to":[2,5,3],"mirror":{"axis":"x","plane":0}},
    {"part":"body","tool":"add","paint":"#ffae39","from":[-1,3,4],"to":[0,3,4]},
    {"part":"body","tool":"erase","shape":"box","from":[-1,7,-4],"to":[0,7,3]}
  ]
}
```

- Use `from` and optional `to` in the part's unposed grid. Both endpoints count. Each coordinate is a whole number from −128 to 127.
- `add` fills empty cells. `paint` changes occupied cells. Both take a paint role or hex colour. Omit paint for `erase`. A part must keep at least one cell.
- The default `line` connects endpoints with a tip of `size` 1, 3, 5 or 7. For `box` or `ellipsoid` omit size and use opposite corners of a volume. Keep one coordinate fixed for a flat shape.
- Reflect across `x`, `y` or `z`. Plane 0 maps cell 0 to −1. Plane 0.5 mirrors through cell 0 itself. Symmetry affects only the chosen part.
- Send up to 64 ordered strokes. Each can cover up to 8,192 cells including reflections, with 32,768 total per request. The result still needs to fit the model limits. A failed preview makes no changes.

## An animated design

```json
{
  "id":"candle",
  "name":"Floating candle",
  "unit":16,
  "duration":2,
  "parts":[
    {"id":"base","boxes":[[-3,0,-3,6,1,6,"dark"],[-2,1,-2,4,6,4,"#ffc867"],[-2,7,-2,4,1,4,"light"]]},
    {"id":"flame","parent":"base","pivot":[0,8,0],
     "boxes":[[-1,9,-1,2,3,2,"#ff893e"],[0,12,-1,1,1,2,"glow"]],
     "keys":[{"at":0,"rotate":[0,0,10]},{"at":1,"rotate":[0,0,-10],"move":[0,1,0]}]}
  ]
}
```

- Use `[x,y,z,width,height,depth,paint]` for a box. Start at the low corner. Use integer cells, positive sizes and ends inside −128 to 128. Later boxes in a part paint over earlier ones. Internal faces are removed.
- Y is up and +Z faces the viewer. Put a floor prop's foot at the origin. `unit` gives cells per metre. Choose 4, 8, 16, 32 or 64. At the default of 16, a player is about 30 cells tall.
- Use any `#rrggbb` colour, or one of `dark base trim light metal glow foliage sprout wood glass accent shadow stone`. The `finish` chooses a set of swatches and keeps custom colours. Try `Orchard`, `Coast`, `Ember`, `Midnight`, `Alpine`, `Garden`, `Harbor` or `Festival`. Finish colours are baked into the GLB.
- Every part has its own ID, boxes and optional `pivot`, `parent`, rest `rotate` and `keys`. IDs start with a lowercase letter and allow up to 32 lowercase letters, digits or dashes. Draw all parts and their pivots on the same unposed grid. The default pivot is `[0,0,0]`. A parent carries its children when it moves.
- Each key has `at` in seconds and optional `move` in grid cells and `rotate` in XYZ degrees. Movement is relative to rest, in the parent's axes. Rotation is local, on top of the rest angle. Omitted channels use zero. Write times in increasing order. The first pose defaults to rest and the loop closes automatically unless you supply the endpoint. For a full turn add intermediate keys less than 180° apart. The duration ranges from 0.2 to 30 seconds, default 2.
- One part costs one draw per model. Keep fixed boxes together. Use at most 32 parts, 256 boxes, 256 animation keys across all timelines and 24,000 triangles. Align edges and simplify hidden detail for small screens.
- Exports carry their design in GLB metadata. If another application modifies the geometry, import it as an ordinary GLB. Keep the source design separately to continue editing in Studio.
