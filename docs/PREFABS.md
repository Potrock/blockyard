# Linked prefabs

A prefab is a reusable group of objects, characters, components and [events](LOGIC.md). Edit its **definition** to change every linked copy in the project. Move, rotate or resize a single **instance** to change its placement. A **nested** part refers to another definition.

## Build in Studio

1. Open **Scene → Prefabs**. Preview the market, gate or lookout, then choose **Use prefab**. **New prefab** starts with an editable crate. You can also choose **Capture** to save a scene selection. Capturing keeps the original objects in place.
2. Select a part in the preview or in the left list. Drag to move, scroll or pinch to zoom, and drag the background to orbit. Use the inspector for height, yaw, scale, styles, components and replacement assets. **Add part** includes your installed packs and other definitions.
3. Choose **Events** to edit the local logic. Select the market's seller and choose **Edit character** to change [Mina's look, routine or conversation](ACTORS.md) on every copy. The gate opens when you pick up a crystal. Each copy gets its own object and event IDs. Named counters are shared according to their scope. Add HUD panels in **Scene → Logic**.
4. **Place copy** finds space near the scene's starting point or selected island. Check **Scene** for overlaps. **Apply** commits all changes as one undo step. In a hosted draft, **Save & reload** updates the play link.
5. Drag any linked object to move its entire copy. **Edit prefab** changes all copies. **Detach** keeps that copy's objects and events and makes them independently editable. **Remove copy** deletes just that instance. Remove or detach all copies and nested references before deleting a definition.

On phones, **Library** opens the parts list and **Inspect** opens the properties. In the editor, use Ctrl/Cmd+Z to undo, Ctrl/Cmd+Shift+Z to redo, R to rotate and Ctrl/Cmd+D to duplicate a part.

**Export prefab** writes a portable `.prefab.json` file with the referenced definitions and just the assets they use. **Import prefab** adds it to a project. The file can contain custom voxel assets and self-contained GLBs, including animations. It contains no game source. Matching dependencies are reused and conflicting IDs are rejected. The copy is independent of its source project. Share only assets you have the right to distribute. The [style guide](ART.md) is optional.

**Export pack** bundles a definition and its dependencies as a single [asset pack](ASSETS.md#share-a-playable-prefab). Import this JSON through **Scene → Asset packs**. Choose **Use prefab** for a staged import or **Add to project** to keep the pack available under **From packs**. A linked definition is editable in the receiving project. It has no live connection to the source. Each automatic placement picks free channels or explains that none are available.

## Work remotely with MCP

Read `read_api` with `{"section":"prefabs"}` for this guide. Use `read_prefabs` with `{"game":"harbor"}` to get the current revision, definitions, placed instances, generated IDs and scene totals. Check `editable` before writing.

Use `save_prefab_pack` to save one definition to your private library. `install_asset_pack` takes optional `instances` using the pack's short prefab IDs. For a pack already installed, use `{"op":"import","pack":"crossing","prefab":"ferry","as":"pier"}` followed by a `place` operation with `prefab:"pier"`. Without `as` the key comes from the pack summary. An identical reimport reuses the definition. A conflicting reimport fails safely. [See the complete example](ASSETS.md#try-the-same-workflow-over-mcp).

### Preview a proposed edit

Pass an array of ordered operations as `proposal`. The preview does not modify a draft. This example defines a lamp and bench, nests them under a shelter and places two linked copies.

```json
{
  "game": "harbor",
  "id": "rest-stop",
  "proposal": [
    {
      "op": "define",
      "definition": {
        "id": "seat",
        "name": "Lamplit seat",
        "parts": [
          { "id": "bench", "asset": "Bench Classic Orchard" },
          { "id": "light", "asset": "Lamp Classic Harbor", "x": 1.9, "z": -0.4, "scale": 0.75 }
        ]
      }
    },
    {
      "op": "define",
      "definition": {
        "id": "rest-stop",
        "parts": [
          { "id": "row", "prefab": "seat", "z": 1 },
          { "id": "shade", "asset": "Oak Tall Garden", "x": -1.5, "z": -0.5, "scale": 1.4 }
        ],
        "logic": {
          "nodes": [
            { "id": "arrival", "type": "enter", "object": "shade", "range": 3, "once": true, "next": "note" },
            { "id": "note", "type": "toast", "text": "Catch your breath under the oak." }
          ]
        }
      }
    },
    { "op": "place", "instance": { "id": "west", "prefab": "rest-stop", "x": -5, "y": 70, "z": -4 } },
    { "op": "duplicate", "id": "west", "as": "east", "changes": { "x": 5, "yaw": -30 } }
  ]
}
```

With `id`, the result includes dependencies, asset keys and a thumbnail. Set `image:false` to skip image generation. The thumbnail shows voxel assets and characters in a neutral pose. Use Studio for GLB meshes, motion and final lighting. Check scene placement in a playtest.

### Save and reuse

Send the same operations to `edit_prefabs` as `edits`, with `game` and the fresh `revision`. One call saves one revision. Pass `preview:false` to defer a build. Each operation must produce a valid project, so define dependencies first. Re-read on conflict.

| Operation | Required fields | Optional fields and behavior |
| --- | --- | --- |
| `define` | `definition` with `id` and `parts` | `name` and `logic` belong inside the definition. Set `replace:true` on the operation to replace a complete definition. Preserve part IDs to keep references stable. |
| `capture` | `id` and `objects` with existing scene object IDs | `name`, `replace`, `pivot:{x,y,z}`, `rules:true`. Selecting any linked member includes the entire copy as a nested part. The default pivot is the middle of the selected centers in X/Z at the lowest Y. |
| `place` | `instance` with `id` and `prefab` | Supply world placement fields in `instance`. |
| `update` | Instance `id` and `changes` | Patch one or more placement fields. |
| `duplicate` | Instance `id` and new ID `as` | `changes` overrides placement fields. Supply a different position to avoid stacking. |
| `detach` | Instance `id` | Keep the expanded objects and move their local rules into the scene graph. |
| `remove` | Instance `id` | Remove that copy and its rules. |
| `delete` | Definition `id` | Delete an unused definition. |

For `copy_prefab`, read both drafts first. Supply the destination `game` and `revision`, the source `from` and `sourceRevision`, and the definition `id`. This copies the dependency tree and required assets. Place an instance separately. The write checks both drafts' access and revisions.

## Placement and limits

- IDs use 1–40 letters, digits, underscores or hyphens. A definition holds local parts with `id` and either `asset` plus optional `components`, or `prefab`. For custom assets use the keys from `read_scene`.
- Part positions `x,y,z` default to zero relative to the parent. A placed instance defaults to world `(0,70,0)`. `yaw` defaults to zero degrees. Positive 90° rotates +Z toward +X. `scale` defaults to 1. Nested transforms compose from the root. Each placed object must fit X/Z ±256, Y 0–240 and scale 0.25–3.
- An instance's integer `channelOffset` of 0–29 shifts local Plate, Latch and open channels together. Offsets add through nested parts and wrap from 30 to 1. Choose different offsets for independent puzzles. Studio tries to find unused channels for **Place copy**.
- Local rules target direct object parts by ID. Edit the child definition for its own rules. Capture with `rules:true` copies complete enter and collect chains triggered by selected loose objects. Include every referenced target. Other scene rules remain in the scene.
- A project supports 32 definitions, six nested levels, 256 library parts and 256 library nodes. The expanded scene, including ordinary objects, supports 64 objects, 8 characters, 128 nodes and 16 event triggers. A single path supports up to 64 nodes. Use 1–32 edits per call. Cycles and broken links are rejected.
- `read_scene` returns expanded objects and the scene's own logic. Pass `includePrefabs:true` for metadata. Use `read_prefabs.links` to resolve generated IDs, which can be shortened. `edit_objects` changes individual loose objects. Use `edit_prefabs` for linked copies.
- `create_game` accepts ordinary `objects` alongside `prefabs:{definitions,instances}`. For a full `update_scene` replacement include the complete expanded `objects` and matching `prefabs`. In most cases a targeted edit is simpler. The game receives ordinary objects and compiled rules with no per-frame prefab expansion.
