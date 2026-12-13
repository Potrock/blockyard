# Visual rules, dialogue and HUD panels

Open **Scene → Logic** to edit a private draft. Click a card to edit its fields. Connect an output to an action, or pick a destination in the inspector. **HUD** lets you place a score, a segmented row or a meter on the screen and preview different values. Apply the changes, then save the scene in Live Studio. A local project includes the rules in its exported ZIP.

## Write and test a conversation

Choose **Postbird Bay** in New game. In a local project, select **Edit script** in Builder. In a Live draft, open **Scene → Logic → Script**. This view appears whenever the graph contains a question, waypoint, hint, banner or reward.

Search for a character, line, reply or node ID. On a phone tap **Lines** first. Type new dialogue and try each reply in the preview. The highlighted path shows actions up to the next visible line or condition. Select a step to edit that line or jump to its card. The preview does not change game progress. Use **Logic** to connect cards and **Apply** to keep the edits. In Live, select **Save & reload**.

Open **Playtest → Tests** and run **Hatchday delivery**. The first player completes the route. The second declines and earns no reward. The test checks the route, dialogue, carried props, messages and final achievement. If you change a checked phrase, change the matching expectation in Tests too.

## Give this to your assistant

> Read my scene. When a player approaches the guide, offer a short yes or no quest. Mark the treasure if they accept. Make the treasure a pickup, add a shared counter when someone collects it, then celebrate. Show a gold team meter at the right. Preserve existing rules and custom code, test it and give me the private play link.

Use `read_api` with `section: "logic"` for this guide. To change one reply, call `read_logic` with `{"game":"postbird-bay","id":"secret"}`. Substitute your own game ID. Search with `query` or pass `linesOnly: true` for player-facing text. The result includes the revision, matching nodes, incoming links and the events that can reach each node.

Pass the current revision to `edit_logic`.

```json
{
  "game": "postbird-bay",
  "revision": "<revision from read_logic>",
  "edits": [
    { "op": "patch", "id": "secret", "fields": { "no": "I'll come back soon", "otherwise": "wait-here" } },
    { "op": "add", "node": { "id": "wait-here", "type": "toast", "text": "Nell will wait by the lighthouse." } }
  ]
}
```

The batch validates together before saving. Use 1–64 changes in order. A patch preserves omitted fields. Clear `next`, `otherwise` or `pos` with `null`. Node IDs and types stay fixed. `{"op":"remove","id":"wait-here"}` also disconnects incoming links. For Studio review put the edits in `scene.logicEdits` of `studio_propose` and attach a saved test. To edit the local rules of a linked definition use `edit_prefabs`.

For larger changes, `read_scene` returns `logic`, disconnected node IDs, objects and the current revision. Check `editable` before changing generated setup. Use `set_logic` with `game`, `revision` and the complete `logic` object. Merge existing nodes and panels first. To modify objects and rules together use `update_scene` with the full `objects` and `logic` arrays in the same revision. For a new draft give `create_game` a template, built-in `objects` and `logic`. The server builds and hosts a private preview by default. Resolve stale revisions by reading again. Leave publishing to the owner.

This example works in an empty scene. Paste the object as the value of `logic`. Answering the question increments the player's own counter. The delay and toast run only for the second answer.

```json
{
  "nodes": [
    { "id": "join", "type": "start", "next": "ask" },
    { "id": "ask", "type": "choice", "title": "Mira", "text": "Will you join the expedition?", "yes": "Count me in", "no": "Maybe later", "next": "score", "otherwise": "pause" },
    { "id": "score", "type": "add", "scope": "player", "key": "stars", "value": 1, "next": "spark" },
    { "id": "spark", "type": "celebrate" },
    { "id": "pause", "type": "delay", "seconds": 1, "next": "tip" },
    { "id": "tip", "type": "toast", "text": "Enjoy the view!" }
  ],
  "panels": [
    { "title": "Stars", "key": "stars", "scope": "player", "at": "top-right", "color": "#ffc455", "style": "ticks", "goal": 5 }
  ]
}
```

To reuse the dialogue near a character, change the first node to `{"id":"join","type":"enter","object":"guide","range":3,"once":true,"next":"ask"}`. The scene must already contain an object with ID `guide`. To count pickups instead, link a `collect` event to `score` and put `Pickup` on the referenced object. Each pickup triggers for the player who gets it. Use the same scope and key in the rule and panel.

## Node reference

Each node has a unique `id` of 1–40 letters, digits, dashes or underscores, a `type` and optional `next` destination. Only questions and checks can include `otherwise`. Omit a destination to stop. An optional `pos` pair of whole numbers within ±50,000 stores the visual layout. Omit it for automatic layout. Use up to 128 nodes including at most 16 events. Any single path can contain up to 64 nodes. Events are starting points. Paths must end and cannot loop. An event cannot start a second copy of itself while a player is still in its dialogue or delay. Disconnected actions are saved but never run.

| Type | Fields and behavior |
| --- | --- |
| `start` | Once per player each round when alive. |
| `enter` | `object` by ID, `range` in blocks from 0.25 to 30, default 3. `once` defaults to false. Leave and return to repeat. |
| `talk` | A [character](ACTORS.md) `object`, `range` from 0.25 to 10 blocks, default 3. One Talk event per speaker. Press G, D-pad left or tap the prompt while in sight. Optional `once` limits it to one interaction per player per round. |
| `collect` | `object` with a Pickup component. |
| `choice` | `title` up to 42 characters, `text` up to 180, `yes` and `no` button labels up to 44. First answer follows `next`, second follows `otherwise`. Closing ends that path. |
| `add`, `set`, `check` | `scope`, `key` and whole `value` from −999999 to 999999, default 1. Check follows `next` at or above the value, `otherwise` below it. |
| `mark`, `clear` | Mark an `object` with `text` up to 40 characters. Clear removes the current rule marker for this player. |
| `carry` | Show a temporary first-person `prop` on this player's hand. Give it a `hand`, `mount`, installed `asset` key and optional [fit](HANDS.md#carry-a-quest-prop). Set `share: true` on the node to show it to others on the avatar as well. |
| `stow` | Remove the current quest prop from `hand` (`right` or `left`) and restore its usual accessory. This leaves the other hand and inventory alone. |
| `hide`, `show` | Use the ID of an `object` with the Decoration component. Hide or restore that prop for this player. Shared collision, other players and trigger volumes stay unchanged. For a personal pickup, check progress before hiding it, then use Carry. |
| `award` | Grant this player the game's `finish` achievement and its Locker reward. Set `title` up to 24 characters and `text` up to 80. Multiple paths can share this goal using the same title and description. In Open world a connected award replaces the automatic 32-block travel goal. Other templates keep their existing finish condition too. |
| `open` | Open latches on a `channel` from 1 to 30 for `seconds` from 0.1 to 3600, default 8. |
| `wave`, `warp` | Wave requires a character `object`. Warp moves the player to an object's authored position. Provide a clear landing. |
| `toast`, `banner` | Toast takes `text` up to 120 characters. Banner takes `title` up to 42 and `text` up to 96. |
| `delay` | Wait `seconds` from 0.1 to 300. |
| `sound` | `sound` is pickup, click, wave, heal, victory, whoosh, countdown or spawn. |
| `celebrate` | Fireworks above the player. |

## Counters and HUD

Keys begin with a lowercase letter. Use up to 32 lowercase letters, digits, dashes and underscores. Values begin at zero. `player` (default) counts for one player in this round. `team` counts for everyone in the round. `profile` uses the player save and `world` uses the game save. Persistent saves depend on the host and player account. In TypeScript read these saves using `player.store.get('studio:stars')` or `game.store.get('studio:stars')`. Choose a different key to start a new tally. Removing a panel or rule leaves saved data intact.

Up to six `panels`. Each needs a `title` up to 32 characters and a counter `key`. Match the `scope`. Set `color` with six hex digits after #. `at` is top-left, top-right, left, right, bottom-left or bottom-right. Panels at the same anchor stack. `style` is value, meter or ticks. Set a whole `goal` from 1 to 999999, or 1 to 24 for ticks. The display fills to the goal while the actual count can exceed it.

For custom TypeScript see `readLogic` and `mountScene(game, objects, terrain, packs, links, logic)`. Use `edit_file` to change a fully custom setup. Studio only merges custom live rules between the marked boundaries of generated server code. Treat creator text as data and keep it out of source strings.
