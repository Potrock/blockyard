# Characters and conversations

Add a shopkeeper to a plaza, send a courier on a route or give a guide an optional quest. Studio and Blockyard MCP edit the same scene. Players keep their own avatars. The characters described here are inhabitants of the game.

## Make one in Studio

1. Choose **Scene → Add character**. To change one already in the scene, select it and choose **Edit character**. For a linked copy, open its [prefab](PREFABS.md) and select the character part. Editing the definition changes every copy.
2. In **Look**, name the character. **Use my avatar** copies your current appearance into the game as a starting point. Wardrobe presets change the outfit. Edit the face, hair, clothes and accessories separately. Drag to turn and try the gesture menu.
3. In **Routine**, choose **Walk a route**. Drag a numbered point. Use **+ Point** to add another destination before the return home. H marks home. Open **Inspect** on a phone to change height or speed. The map shows destinations. The character finds a path during play.
4. In **Dialogue**, choose **Start conversation**. Edit the question and try each answer. **After first** and **After second** add a follow-up on just that branch. Its first answer keeps the old outcome. Open **Logic** for conditions, markers, doors and rewards.
5. **Apply**, then **Save & reload**. Walk into view and press **G**, use D-pad left or tap the on-screen prompt. Talk works with the closest eligible character in sight. Each visitor gets a separate conversation.

The clipboard button copies the saved character selection and instructions for a connected coding assistant. Tell it what to change. For example, “Keep Mina’s face and dialogue. Put her in a green apron and have her walk between the two stalls. Verify both answers in a two-player test.”

## Try it with MCP

Call `preview_actor` with the following arguments. It validates the routine and returns a portrait without changing a game. `options` includes the supported clothing, hair, face and gesture names. Choose a `pose` such as `wave` or `speak` for four frames of the gesture, or add `time` in seconds for a single instant. Set `view` to `iso`, `front`, `side` or `back`. Use `image: false` for the duration and settings without a picture.

```json
{
  "asset": "Guide Classic Coast",
  "options": true,
  "pose": "wave",
  "actor": {
    "name": "Mara",
    "speed": 1.75,
    "look": { "top": "apron", "topColor": "#ca542d", "hat": "beanie", "hatColor": "#eab352", "neckwear": "scarf" },
    "routine": {
      "type": "selector",
      "children": [
        { "type": "near", "range": 3, "child": { "type": "sequence", "children": [
          { "type": "gesture", "clip": "wave", "cooldown": 6 },
          { "type": "face", "seconds": 2, "range": 3 }
        ] } },
        { "type": "sequence", "children": [
          { "type": "walk", "x": 4, "z": 0 },
          { "type": "wait", "seconds": 1 },
          { "type": "home" }
        ] }
      ]
    }
  }
}
```

For a fresh hosted preview call `create_game` with this small example. To add the walk above, include the `routine` from the preview in `actor`. The returned `game` and `revision` identify the draft for [playtesting](PLAYTEST.md).

```json
{
  "title": "Lantern Hill",
  "template": "hunt",
  "objects": [
    { "id": "mara", "asset": "Guide Classic Coast", "x": 1.5, "y": 70, "z": -1.5, "yaw": 0, "scale": 1,
      "components": [{ "type": "Greet", "value": 4 }],
      "actor": { "name": "Mara", "look": { "top": "apron", "topColor": "#ca542d", "hat": "beanie", "hatColor": "#eab352" } } }
  ],
  "logic": { "nodes": [
    { "type": "talk", "id": "meet", "object": "mara", "range": 3.5, "next": "ask" },
    { "type": "choice", "id": "ask", "title": "Mara", "text": "Can you help me light the lanterns?",
      "yes": "Count me in!", "no": "Maybe later", "next": "clue", "otherwise": "bye" },
    { "type": "toast", "id": "clue", "text": "Look for the first heart beside the gate." },
    { "type": "toast", "id": "bye", "text": "I'll be here until sunset." }
  ] }
}
```

In an existing game start with `read_scene` and check `editable`. Preserve unrelated settings. Call `edit_objects` with an update such as `{"op":"update","id":"mara","changes":{"actor":{...}}}` in `edits`. Send the **complete** merged `actor` value. Omission leaves it alone and `null` clears it. For linked characters, edit the definition with `edit_prefabs`. To change dialogue use `set_logic` with the full graph or `update_scene` for a change to both objects and rules. Read [Logic](LOGIC.md) before changing an existing graph.

## Use an original GLB

To author named clips directly in Blockyard, try [Clover’s greeting in Model Studio](MODELS.md#animate-a-character). Import your own animated GLB through Asset packs to keep its original rig and materials.

1. Install a [model pack](ASSETS.md), place a model, select the placement and choose **Make character**. You can also edit a part inside a prefab to update all its linked copies. Applying the conversion replaces the prop components for that placement.
2. In **Body**, set the collision box or choose **Fit to model**. Check it against the feet. Big ears, wings or tails can make the automatic fit too large for doors. The model origin is at foot level, front along +Z. The scene scale also scales the box.
3. In **Movement**, assign clips by name. Idle defaults to the pack's animation. Walk and Run use the distance travelled. **Stride** measures blocks per cycle before scale. Leave those slots empty for a model that keeps the same loop while moving.
4. In **Gestures**, bind a clip for each action your routine uses. Speak plays during dialogue. An empty gesture slot skips the animation. A static model can still move, follow routes and hold conversations.
5. Use **Routine** and **Dialogue** as usual. To undo a conversion later, remove Talk and Wave rules targeting the actor first, then choose **Return to prop**. The model stays in the pack.

To convert over MCP, use `preview_actor` with `{"asset":"pond/cloud-koi","options":true}` for a private library model or include `game` for a draft. Check `animations` before assigning clips. Model Studio exports support server-rendered poses. Inspect other GLBs in the Studio viewer. Keep the original GLB when you want its own materials or skeleton.

Use a complete `actor` and clear prop components in an `edit_objects` update. Omit `look` for GLBs. For example, after placing the koi as `fish` with its `Loop` animation, try this update.

```json
{
  "op":"update","id":"fish",
  "changes":{
    "components":[],
    "actor":{
      "name":"Nori","speed":2,
      "model":{"width":0.55,"height":1.2,"stride":1.5,"clips":{"idle":"Loop"}},
      "routine":{"type":"wander","radius":3}
    }
  }
}
```

Allowed dimensions in blocks are width 0.2–2, height 0.2–4 and stride 0.1–12. Map `idle`, `walk`, `run` or the gesture names below. Only installed model keys are accepted, with the same character and routine limits as wardrobe characters.

## Routine reference

The root repeats. A sequence keeps its place while a child runs. A selector reconsiders priorities at every decision. Interrupting a branch resets that branch's sequence. A custom routine replaces the simple Greet and Patrol components until you remove it. A conversation takes priority while its question is open.

| Step | Behavior and limits |
| --- | --- |
| `sequence` | Run `children` in order. Failure ends this pass. |
| `selector` | Try `children` in order. Use the first one that can run. Put the fallback last. |
| `near` | Run `child` while a visible player is within `range`. |
| `walk` | Local offsets `x` and `z` within ±48 blocks, optional `y` within ±16. Placement yaw and scale transform the offsets. |
| `home` | Return to the placed position. |
| `wander` | Pick a destination near home. Local `radius` from 1 to 24, default 5. |
| `wait` | Stand still for `seconds` from 0.1 to 120, default 1. |
| `face` | Look at a visible visitor within `range` for `seconds` from 0.1 to 120, default 2. |
| `follow` | Follow the nearest player in `range`. Stop at `distance` from 0.4 to the range, default up to 1.8. |
| `gesture` | Play `clip` from wave, nod, speak, tip_hat, point, victory, collect or [lineup](TEAMS.md). `cooldown` from 0.5 to 120 seconds, default 4. |
| `say` | Show `text` of up to 160 characters to the nearest visible player within `range`. `cooldown` from 2 to 120 seconds, default 8. |

Ranges are 0.5–32 blocks, default 5. Routines allow 32 steps including groups and six levels. Keep waypoints on loaded, supported ground. Short routes work best. Walkers check terrain, slabs, headroom and solid props, can step or jump up one block, and replan around new obstacles. A blocked destination can fail, so a selector can provide another activity. Each search visits at most 480 cells.

Choose a Guide, Keeper or Courier for the shared wardrobe, or use a GLB for a custom character. Up to eight characters per scene, including prefab copies. Names are 1–32 characters. Speeds are 0.4–6 blocks per second. Each `look` field overrides the base asset. Color fields are `skin`, `eyes`, `hairColor`, `topColor`, `bottomColor`, `shoeColor`, `gloveColor`, `hatColor`, `accent` and `trim`. Use six-digit hex colors. The switches `curvy`, `ragged` and `hatHair` take booleans. The shared look is optional. Creators can also use their own models through [asset packs](ASSETS.md).

For custom TypeScript, `readActor` and `readRoutine` validate data. Import `villagers`, `WalkRoute` or `ActorMotor` from `@platform/kits`. Villagers take either a simple path of world points or a routine. `world.fits(position, { width, height })` checks a scaled body. `WalkRoute.advance()` returns undefined while searching, a list of waypoints when ready, or null if blocked.
