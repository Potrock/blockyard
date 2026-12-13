# Build and host with Blockyard MCP

Build in your own coding assistant and use Studio for visual editing, playtesting and releases. Blockyard stores your source, builds it and hosts a multiplayer preview. You can close your laptop and the last working build stays online while the host is running.

For offline examples, `asset_pack_guide` returns a `creatorKit` download link. Extract it and open `start.html`. The kit includes editable game ZIPs, original art, a standalone upload helper, prompts and a two-player test.

## Connect a coding assistant

Direct Studio links open the editor before joining a game. Bookmark `/?studio=connect` for setup or use the `studio` link returned by MCP to resume a draft. Closing Studio returns you to the selected game. The draft link still requires the owner's account or an editor invitation.

Open **+ Create → Connect MCP** on your Blockyard site, or go directly to `/?studio=connect` on that site. Choose **Codex** or **Claude Code** and copy the command. You can also start from the terminal if you already have your host's MCP URL. You need a Blockyard account with upload access. You can sign in and accept the host's terms during connection.

The assistant runs under the account and billing settings you use in your local client. Choose [Codex with your ChatGPT plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) or [Claude Code with a supported subscription](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan). Check which account your client is using, especially if you also use API keys. Plan limits still apply. This workflow needs no AI provider key on the Blockyard server and no local game checkout.

The commands below use the default development host from `npm run dev`. For a hosted server, replace `http://localhost:8787/mcp` with the HTTPS address shown in Studio.

### Codex

```sh
codex mcp add blockyard --url http://localhost:8787/mcp
```

Approve the request in your browser. If the browser doesn't open, run `codex mcp login blockyard`. Start a new [Codex session](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

### Claude Code

```sh
claude mcp add --transport http --scope user blockyard http://localhost:8787/mcp
claude mcp login blockyard
```

You can also choose Blockyard in [Claude Code's `/mcp` menu](https://code.claude.com/docs/en/mcp) to authenticate. The user scope makes the connection available across your projects.

### Make a first game

If you typed an idea or picked a template in **New game**, **Connect MCP** brings it into **First prompt**. Choose **Game**, **Art**, **World**, **Code** or **Test**. Edit the suggestion, choose **Copy prompt** and paste it in a fresh conversation with your connected assistant.

For an existing project, open its Studio link before selecting **Connect MCP**, or pick it from the project menu. Each project and task keeps separate edits while setup is open. **Refresh** checks connections and finds newly created drafts. **Open draft** opens the editor. **Play** appears when there is a working preview. Switching to **Local** brings back the original idea and template.

Studio keeps the idea and prompt in memory. Opening setup sends neither one to your assistant. Copy any edits you want to keep before leaving setup or reloading the page. Try this as a first request.

> Use Blockyard to make Lantern Dash, a timed scavenger hunt. Check my games first. Add a combo bonus for quick pickups, test it and give me the play and Studio links.

- **Play** opens the hosted preview for anyone with the link, as a guest. Leave it open for live changes. Player progress in previews is temporary.
- **Studio** opens that exact remote draft for its owner or invited editors. The link itself grants no editing rights.
- **Publish** creates or updates the release under its game ID. The default MCP connection cannot publish. The owner can publish a passing build in Studio. Listing a game publicly is a separate choice.

Ask your assistant to change something while you play. The preview address stays the same. You can return later from another machine using `list_games` or **Live**. A failed build leaves edits saved and the last successful build playable. Fix the reported problems using the latest revision.

### Start with a delivery story

> Create a game from the postbird template. Run the included Hatchday delivery test. Find Nell's reply in the script, make it warmer and run the same test again. Give me the play link and Studio link. Keep it unpublished.

1. Call `create_game` with `{"template":"postbird"}`. Keep the returned `game` and `revision`.
2. Call `list_playtests` with those values. Use the saved test's `id` and `testRevision` as `savedTest` in `run_playtest`. Check `report.passed` and `errors`.
3. Call `read_logic` with the game ID and `"id":"secret"`. [Edit that one line](LOGIC.md#give-this-to-your-assistant) with `edit_logic`. Use `scene.logicEdits` in `studio_propose` if the creator requested review.
4. Run the saved test using the new game revision. Keep the original play link open to see the updated build.

### Manage access

For local GLB files, choose **Art → Use my GLB**. The [standalone helper](ASSETS.md#approve-one-private-upload) accepts `--authorize` for a single private pack creation or revision. Approve it in the browser on the machine running the helper. This approval gives the helper no access to game drafts and expires after a successful upload or five minutes. A separate editor connection retains its own permissions.

Only approve a connection you started. The local app supplies its display name. It can read and edit your drafts, copy the source of games you own, edit projects shared with you and delete your own drafts. Its AI provider may process the files it reads. Keep secrets out of game files and prompts.

Under **Live → Editor access**, **Disconnect** revokes one connected app and **Disconnect all editors** revokes every connection and manual editor token for the account. Existing previews stay hosted. **Delete draft** stops a preview.

For a [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports) client without OAuth, open **Manual editor token**. Store the token in a secret store and send it as `Authorization: Bearer <token>` to `/mcp`. Keep **Also allow publishing** off for everyday work. Never put tokens in URLs or checked-in files.

## Start on the website

1. Sign in on a server where you have upload access. If prompted, review the upload terms in Studio or **Your games**. For local development, run `npm run dev` and sign in with a development account.
2. Choose **Playtest online** on the new project screen or in the local Builder to create a hosted copy and open the preview. In **Live**, choose **Start from local draft** to copy your current Studio project once, **Open hosted game** to copy a game you own, or select an existing remote project. Use **Local** to return to the separate browser copy. The left panel shows projects and files. The right panel contains publishing and MCP controls. On a phone, use the panel buttons on the top bar to open them.
3. Choose **Playtest** for a guest preview in Studio or **Open preview** for a separate tab. In the Live editor, try **Save & reload** or press Cmd+S / Ctrl+S. Saving builds the draft, while **Publish…** is a separate action.
4. Use **Download source** for a ZIP of all the saved remote files. **Delete draft** permanently removes that copy and stops the preview. Published games stay online.

## Chat inside Studio

Use your own MCP client and model plan. Sign into the same Blockyard account in Studio and in the [MCP connection](#connect-a-coding-assistant).

1. Open a saved **Live** draft. Choose **Assistant** in the editor toolbar, or search for **Open assistant** with Cmd/Ctrl+P.
2. Choose **Copy pairing prompt**. Paste it into the connected client and approve the tools you want to use there. Keep that client open. **Listening** means it is waiting for your next message.
3. Type a request and press Enter. Shift+Enter inserts a line. Use the paperclip to attach a saved file location, or pick an object in **Scene → Ask via MCP → Ask in Studio**. Studio shows the selection before you send. Save local edits first.
4. Open **Playtest** to watch a running build. [Preview capture](PLAYTEST.md) requires a separate opt-in. A reply that spans a change gives the owner **Review changes** to compare the starting revision with the current draft, including any intervening saves by other editors.

For example, select a bench and ask “Turn this toward the lookout and test that two players can still leave spawn.” The assistant can read the scene, edit the selected ID, run a test, then answer in Studio.

The pairing prompt includes a temporary chat ID. Keep it private. It works only with an existing authorized MCP connection for that editor and draft. Pairing grants no additional project permissions. The browser sends an explicit message and optional selection coordinates to Blockyard. The assistant can use its normal editor access to read the saved files. The chat transcript stays in the tab. The server holds the pending request in memory until delivery, cancellation or disconnect. Your client or model provider may retain its own history and apply usage limits.

The client should call `studio_next` with `game`, `session` and `waitSeconds` (0–20, default 15). A `request` includes its ID, the draft revision, message and optional selection. Call `studio_reply` with the same `game`, `session` and `request`, and a plain-text `message`. Use `progress: true` for interim updates at least half a second apart. A final reply or question ends the turn. Only one request can be active. Stop on `closed` or `busy`. The pairing prompt asks the client to stop after three consecutive idle polls. To resume, ask it to listen again or copy a new prompt.

**Hide assistant** keeps the chat active. **Cancel request** withdraws a queued request. After delivery, **Stop replies** and **Disconnect chat** cannot interrupt actions already running in the client. Stop those there. Leaving the project ends the link, which also expires after an hour. Use **Editor access** to revoke a connection.

### Review proposals before applying

Turn on **Propose** beside the paperclip to ask your client to send changes for review. This is an instruction to the connected client. It keeps its normal editor permissions and can still write files directly. For a proposal the server checks the saved revision, prepares the exact files in isolation and runs a test. No files are saved to the draft or served to players at this stage.

Choose **Review proposal** to inspect each changed file. **Changes** highlights edits. **Before** and **After** show the complete files, including long lines omitted from the comparison. Check the simulation results below the files. **Apply & rebuild** saves all reviewed files in one revision and rebuilds the preview. **Decline** discards them. If anyone saves a newer revision, request a fresh proposal. Closing chat also discards an unaccepted proposal.

When `studio_next` returns `propose: true`, use `studio_propose` in place of a final `studio_reply` for edits. Include `game`, `session`, `request`, the original `revision` and a summary in `message`. Supply **one** of the following.

- `edits` uses the ordered file operations from `apply_edits`.
- `scene` accepts `objects` with the operations from `edit_objects`, `prefabs` with the operations from `edit_prefabs`, or the settings `logic`, `course` and `landscape`. Include only the areas you want to change. The review includes any generated source.

Proposals allow up to 24 changed text files and 512 KiB total before and after. The default test spawns two players, waits 30 ticks, then moves them forward and left respectively for another 30 ticks. To check a specific goal, include `test` with the same fields as `playtest_game` except `game` and `revision`. A failed build or check returns diagnostics to the client for a retry on the same request. A success returns `status: "proposed"` and a test summary. Wait for another `studio_next` request. The proposed build and the approved preview each count against the normal preview budget.

To reuse a saved [regression test](PLAYTEST.md#save-and-rerun-over-mcp) with `studio_propose`, pass `savedTest` with `id` and `testRevision` instead of an inline `test`. When `studio_next` includes `selection.kind` equal to `test`, inspect the attached plan with `list_playtests` and reproduce the problem using `run_playtest` with `selection.savedTest`. For the proposal, omit both test fields. The attached test is mandatory for that proposal and Studio checks its revision again on approval.

## Test the game remotely

Use `inspect_world` to look around spawn, `playtest_game` to simulate up to four players, or `capture_preview` for a real rendered frame from a connected Studio tab. The [playtesting guide](PLAYTEST.md) includes a two-player test you can paste into a coding assistant. Get the same examples through `read_api` with `section: "playtests"`.

## Work with someone else

In **Live tools**, the owner can choose **Invite editor**. Send the one-use code privately. It expires in 15 minutes. The other person signs in with upload access and chooses **Join project**, or uses `join_project` from MCP. Editors can read and change all draft files and rebuild the preview. Only the owner can invite, revoke, checkpoint, restore, run the built-in agent, delete the draft or publish. **Revoke all** ends shared access and invalidates unused codes. Downloaded copies stay with their recipients.

While a shared draft is open, **Here now** shows other editors by their Blockyard display names. Choose **Share my cursor** to show teammates your file, line and column. Select a teammate's badge to jump to their shared position. Positions can differ if either person has unsaved edits. Cursor sharing is off on entry and stops on **Hide my cursor**, project change or disconnect. The server keeps these positions in memory for the session. MCP receives no cursor feed.

Studio follows incoming revisions without interrupting typing. Independent line edits are combined in the editor. Review them before saving. If both people change the same lines, choose **Review changes** and pick **Use mine** or **Use incoming** for each overlap. **Apply to editor** keeps the result in your browser until you save it. If an incoming change removes the file, you can recreate it with your unsaved text. When the open file changes remotely, Undo groups your outstanding edits together against the new remote version. MCP writes still require the latest revision.

**Checkpoint** stores one copy of all files. **Restore** replaces the draft with that copy and rebuilds.

Use **Scene** on a saved Studio project to edit its objects visually. **Save & reload** applies all scene changes together. **Save copy** preserves the scene as JSON if a remote change prevents saving. For a draft with custom setup, edit the code directly. The [creator guide](CREATORS.md) covers scene data and the optional **Studio AI** service.

### Ask your assistant to edit a selected object

In a saved Live scene, pick an object in the viewport or selection list. Open **Ask via MCP**, describe the change, then choose **Ask in Studio** to prepare a [chat message](#chat-inside-studio). For a one-off request, choose **Copy request** and paste it into your connected assistant. This copies a reference to the object and its current values.

For a linked group, use [`read_prefabs` and `edit_prefabs`](PREFABS.md). For an ordinary object, an assistant should check `read_scene`, verify the selection is still current, then call `edit_objects` with only the changes. For example, turn one bench and create a second one two blocks to the right of the origin.

```json
{
  "game": "lantern-dash",
  "revision": "<current revision>",
  "edits": [
    { "op": "update", "id": "bench", "changes": { "yaw": 45 } },
    { "op": "duplicate", "id": "bench", "as": "bench-east", "changes": { "x": 2 } }
  ]
}
```

You can also use `{"op":"add","object":{"id":"seat","asset":"Bench Tall Orchard","x":2,"y":70,"z":0}}`. New objects default to scale 1, yaw 0 and no components. `{"op":"remove","id":"seat"}` deletes the named object. An invalid operation rejects the whole batch. Untouched objects, packs, attached props and custom live rules stay in place.

A saved scene follows remote changes while you work. If you have unsaved edits, use **Save copy** before **Reload scene**. Reload replaces your local scene with the remote version.

## Compare and recover saves

In **Live**, open **Version history** beside the build badge. The owner can pick a previous save, choose any changed file, and see the edits against the current revision. **Restore file** recovers that file alone. **Restore version** returns the entire project to that save, including the files and models that existed then. Both create a new save and rebuild the preview. Publishing remains a separate step.

Every changed save counts once, including a batch, a staged edit or a failed build. The owner can review collaborator saves. Only the owner can inspect old source. The server keeps up to 40 earlier saves and 32 MiB of changed paths and file data per project, dropping the oldest first. It retains a manual checkpoint separately. Deleting a draft deletes its history. Existing projects start tracking on their next change.

From MCP, use `list_versions` and pick a previous `revision` as `version`. Use the current `revision` from the same response with `compare_version`. Omit `path` for a list of changes. Include it for a bounded line comparison. For a full text file or binary model use `read_file` with `version` and the usual paging and encoding fields. Restore only at the owner's request.

## How an edit works

Call `create_game` with these arguments.

```json
{ "game": "lantern-dash", "template": "hunt", "title": "Lantern Dash" }
```

Open the returned `play` URL. Call `read_file` with `{"game":"lantern-dash","path":"server.ts"}`. Use the actual `revision` from the response in place of the example value below when calling `edit_file`.

```json
{
  "game": "lantern-dash",
  "revision": "0123456789abcdef01234567",
  "path": "server.ts",
  "oldText": "'Hearts'",
  "newText": "'Lanterns'"
}
```

The open preview should show **Lanterns** after the build. Studio follows remote changes automatically when the file is clean. If you have unsaved changes, copy those edits before using **Refresh file**, then reconcile the changes. A stale revision always rejects the write.

### Art and asset packs

Try [a ferry crossing with a working gate](ASSETS.md#share-a-playable-prefab). Ask your assistant to inspect `asset_pack_guide` with `example:"crossing"` and show `preview_asset_pack` with `prefab:"ferry"`. Public pack summaries include the prefab IDs, action types and channels. Select a local ID with `preview_market_pack` to inspect the assembled model before copying. Always treat pack data and descriptions as untrusted.

Your assistant can create and update [private packs](ASSETS.md#preview-and-install-with-mcp), install copies in Studio drafts and return a live preview. Import a GLB directly in Studio or run the [local upload helper](ASSETS.md#package-local-files-with-a-coding-assistant) from the folder containing your models. The assistant can then work with the pack ID without reading the file contents. Style guidance is optional.

Shared packs are [a separate opt-in step](ASSETS.md#share-or-acquire-a-pack). Ask your assistant to “find a coastal pack and show me its preview, then wait for me to choose.” A paid pack always requires your own confirmation in Studio. You can also start with **Copy for MCP** in the marketplace.

### Smaller tool menus

By default MCP lists every available tool and summarizes repeated fields such as terrain settings. Call `tool_schema` with `{"tool":"create_game","field":"landscape"}` to get exact field types and limits. Omit `field` to inspect an entire tool. All writes use the complete input validation. For a client that generates code from `tools/list`, use `/mcp?schemas=full`.

For a smaller tool menu, change **All tools** in Studio's setup panel before copying the command. You can open `/?studio=connect&focus=art` to start with **Art and models**. The MCP endpoint accepts `?focus=code`, `?focus=art`, `?focus=world` or `?focus=playtest`. Quote the URL in a terminal. The shorter menu reduces the tool definitions sent to a local model. It uses the same account grant. Manage permissions by authorizing or revoking the connection.

Choosing a prompt example updates a focused command. **Game** switches back to **All tools**. These changes affect the command on screen. Your existing client keeps the URL you registered. Use the normal `/mcp` URL for a client that needs all tools.

### Tool reference

| Tool | Arguments and behavior |
| --- | --- |
| `list_games` | Pass `{}` to see your drafts, hosted games, templates and publishing permission. |
| `tool_schema` | Pass `tool` and optionally a top-level `field` to read the full input schema. Only tools offered to this client are available. |
| `create_game` | Give a `title` or `idea` to generate an available ID, or choose a `game` ID with 2–32 lowercase letters, digits or dashes, beginning with a letter. Use the returned `game` for subsequent edits. Supply `template` (`hunt`, `jumps`, `sprint`, `rover` or [`isles`](VOYAGE.md)), optional `title` and `idea` using [Studio's local rules](STUDIO.md), or provide a complete `files` map of text sources. A draft doesn't reserve the public ID. |
| `open_game` | Copy the current uploaded source of a `game` you own. Each account gets its own draft. Resume an existing draft with `list_files`. |
| `browse_remixes` | Find [games shared for remix](REMIX.md). Filter by `game` or `search`. Use `next` as `offset` for more results. |
| `remix_game` | Pass the selected `game`, `version` and `snapshot` with optional `newGame` and `title`. Creates an independent, credited draft. Supports `preview: false`. |
| `review_remix` | Owners can inspect the current released file inventory and permissions by `game`. Read `read_api` section `remixing` for a walkthrough. |
| `share_remix`, `unshare_remix` | Publishing rights required. Pin `game`, `version` and `snapshot` from the review. To share, obtain explicit permission and pass `confirmRights: true`. A link-only game also requires consent to `listInDirectory: true`. |
| `list_files` | Pass `game` for paths, sizes, revision, `play` and `studio` links, build `problems` and recent runtime `issues`. The `hosting` field is `live`, `last_good_build` or `offline`. Only `ready: true` means the current revision is playable. |
| `read_file` | Pass `game` and `path`. The default page is 32,000 characters. Pass `limit` up to 262,144 and use `next` as `offset` until it is null. Use `encoding: "base64"` for binary files. |
| `search_files` | Find literal `query` text in a `game`. Returns up to 80 matching lines with paths and line numbers. |
| `read_api` | Look up a symbol with `query` or a starting `line` in `section`. Choose `game`, `models`, `scene`, `landmarks`, `wardrobe`, `physics`, `packs` or `art` for code. Choose `style_guide`, `asset_guide`, `hands`, [`teams`](TEAMS.md) or `voyage` for walkthroughs. Find trees in `park` and currents in `tides`. Inspect `routes`, `coast`, `town`, `townsfolk` and `boats` for island creation APIs. Read `glb_example` or `upload_helper` for complete local scripts in the `text` field. |
| `write_file` | Create or replace `path` with `content`. Use `createOnly: true` to reject overwrites, or `encoding: "base64"` for padded base64. |
| `edit_file` | Replace an exact `oldText` with `newText` in `path`. Include enough context for a unique match, or opt into `replaceAll: true`. |
| `move_file`, `delete_file` | Move `path` to an unused `to` path or remove `path`. Use relative paths with `/` separators. |
| `apply_edits` | Send up to 64 operations in `edits`, each with `op` equal to `write`, `edit`, `move` or `delete` and its file arguments. The batch commits together and builds once. |
| `asset_pack_guide` | Get the format and an editable `example` of `starter`, `harbor`, `wild`, `pocket`, `crossing` or `airmail`. Air mail also includes placement and a two-player test plan in `tryIt`. |
| `read_model` | Get [Model Studio](MODELS.md) design JSON using `pack` and `id`, or an `example` of `koi`, `mill` or `blank`. Include `game` to read the copy installed in that draft. |
| `preview_voxel_copy` | [Try an editable copy](MODELS.md#make-a-voxel-copy) of a GLB by `pack` and `id`. Add `game` for an installed model. Optional `resolution`, `colors`, `finish` and `view`. Returns the design, preview and revision without writing. |
| `update_model` | Add an unused model ID with `createOnly:true` or edit a model already installed in a draft. Supply `game`, `revision`, `pack` and updated `design` with the same model ID. Existing placements pick it up when the preview reloads. |
| `preview_model` | Render a PNG from `design`, an `example` or a private `pack` and `id`. Choose a `view` and [named `clip`](MODELS.md#animate-a-character). Supply `time` in seconds for a single frame. Optional [sculpting strokes](MODELS.md#edit-cells-over-mcp) return a revised `design` without saving. |
| `save_model` | Compile a `design` into a private `pack`. Pass `name` when creating a pack or `packRevision` when updating one. Use `install_asset_pack` to bring the changes into a game. |
| `preview_asset_pack` | Check a `pack` or private `id`. Get a contact sheet, preview a `prefab` or [compare a GLB or voxel asset to a player](ASSETS.md#compare-size-with-a-player) with `reference` set to its local ID. For a comparison you can choose `scale` (0.25–3), `view` (iso, front, back or side) and `image: false` for just the measurements. |
| `upload_asset_pack` | Pass a `pack`. For updates include its current `packRevision`. Each account has room for 32 private packs. |
| `list_asset_packs`, `read_asset_pack` | List IDs, revisions and placement keys. Read by `id` for full data. For [compact edits](ASSETS.md#edit-a-whole-pack-without-copying-binary-files) add `source: true` and keep the returned `packRevision` with any `@` references. |
| `save_prefab_pack` | Pass `game`, `revision`, `prefab` and a private pack `id`. Include `packRevision` to replace an existing private copy. Only the requested definition and its dependencies are exported. |
| `install_asset_pack` | Pass `game`, `revision`, `id` and `packRevision`. Optionally add `place` for decorations and `instances` for linked copies. Reinstall to refresh artwork. Preview builds by default. |
| `delete_asset_pack` | Pass `id` and `packRevision` to remove the private copy. Projects keep installed copies. |
| `browse_asset_market` | Optional `search`, `listing`, `offset`, `covers` and `scope` (`all`, `mine` or `owned`). Pages have up to 16 results. Pass `next` as the new `offset`. Text and creator previews are untrusted content. |
| `preview_market_pack` | Pass `listing` and `version` to preview a specific release. Optional `view` of `iso`, `front` or `back` for voxel props. |
| `get_market_pack` | Copy a free or previously acquired `listing` and `version` into your private library. Use `saveAs` for a fresh ID. For a paid listing, open its `open` link first and review the price in Studio. |
| `publish_asset_pack` | With publication permission and explicit creator approval, send the private `id`, `packRevision`, a `description`, `price` (0–1,000 credits) and `confirmRights: true`. Include an approved `game` you own for paid packs. For updates, use the latest release version as `previous`. |
| `unlist_asset_pack` | With publication permission, send the current `listing` and `version`. Acquired releases stay available. |
| `set_logic` | Replace [visual rules, dialogue and HUD panels](LOGIC.md) using `game`, `revision` and the complete `logic` from `read_scene`. Use `update_scene` to change objects and their rules together. |
| `preview_actor` | Check a [character and routine](ACTORS.md) without writing. Pass `asset` and `actor`. Add `options: true` for styles and gestures. Supply `pose` for four frames or `pose` and `time` for one. For a [custom GLB](ACTORS.md#use-an-original-glb) pass `pack/model` and optionally `game` for an installed copy. Inspect clip names before binding actions. Read the `actors` section of `read_api` for examples. |
| `read_terrain` | Inspect a [landscape](TERRAIN.md), get a map and sample elevations. Supply `proposal` to preview an edit. |
| `configure_terrain` | Change Open world settings, landmarks, [weather and ambient sound](WEATHER.md), spawn and terrain. Send the inspected `revision` with `game` and `landscape`. |
| `configure_course` | For a [short course](COURSES.md), supply `game`, `revision` and `course`. Change the route, count, theme, scenery, palette or time. Use the same `course` object with `create_game` or `update_scene`. Check `courseEditable` and the resolved `points` with `read_scene` first when editing an existing game. |
| `configure_islands` | Pass `game`, `revision` and `islands` on an [Island Voyage](VOYAGE.md) project. Change map, names, landmarks, quests or economics. `read_scene` includes the route and objective positions. |
| `preview_reward` | [Try a wearable](REWARDS.md) in a draft. Choose `build`, `pose` and `view`. Add `distant: true` to check the small mesh. A proposed `reward` only affects the preview. |
| `configure_reward` | Save the selected fit with `game`, `revision` and `reward`. See `read_api` sections `rewards` and `painted`. |
| `preview_hands` | [Preview held props](HANDS.md#through-mcp) from an unsaved `pack`, a `game` or the private shelf. Check `assets[].contact.gapMm` for open palms. A proposed pack with stored model references needs its `packRevision`. Omit `mount` to try the pack fit or an estimate. Use `pose: "all"`, `portrait`, `gloves` or `time` to inspect framing. Returns placements, visible area, clipping, centre coverage and an optional PNG. |
| `save_hand_fit` | Save a reusable placement on an asset in a private `pack`. Send its local `id`, `packRevision` and a `fit` containing the mount and transforms. Use `null` to clear. Installed scenes keep their own placements. |
| `configure_hands` | Set [first-person props](HANDS.md) on a Studio project with `game`, `revision` and a complete `hands` list. Each entry names a `hand`, installed `asset` and `mount` of `handle`, `support`, `palm`, `wrist` or `both`. For [one object resting on both palms](HANDS.md#one-object-on-both-palms), use one entry with optional `span` in metres. Use `[]` to remove both. |
| `read_scene` | Pass `game` to read objects, hands, logic, disconnected actions, template settings, component defaults, style options, `packSummaries` and whether setup is editable. Use `includePacks: true` for full pack data. |
| `read_prefabs` | Inspect [linked groups](PREFABS.md) and their members. Pass `id` for a thumbnail and `proposal` for a dry run. |
| `edit_prefabs` | Define, capture, import from an installed pack, nest, place, transform, duplicate or detach linked copies in one revision. |
| `copy_prefab` | Copy a definition with dependencies and assets between two authorized drafts. Supply both revisions. |
| `edit_objects` | Add, update, duplicate or remove individual scene objects by ID in one save. [Example](#ask-your-assistant-to-edit-a-selected-object). |
| `update_scene` | Pass `game`, `revision` and the complete `objects` array. Existing objects you omit are removed. Omit `packs` and `hands` to preserve them or send complete replacements. Supports `preview: false`. |
| `join_project` | Pass the one-use `code` issued by the owner in Studio. |
| `checkpoint`, `restore_checkpoint` | Pass `game` and `revision` as owner. Save one recovery point or restore it and rebuild. |
| `list_versions` | Pass `game` to list owner-only history, including the current save. |
| `compare_version` | Compare an older `version` against the current `revision` of `game`. Add `path` for the line diff. |
| `restore_version` | Recover a previous `version` as a new save of `game` at the current `revision`. Optional `path` recovers just one existing file. Supports `preview: false`. |
| `preview_game` | Build a staged draft or retry a build. |
| `capture_preview` | Pass `game`, `revision` and optionally `image: false` for metrics alone. Requires **Allow MCP capture** in your Studio Playtest tab. |
| `set_game_cover` | Save [cover art](PLAYTEST.md#save-a-game-cover) with `game`, `revision` and `source` set to `preview`, `jpeg` or `remove`. For `jpeg` include the padded base64 `jpeg` field. Set `preview` to `false` to stage the edit. |
| `inspect_world` | Run the current passing preview for one second in a disposable room and inspect the world. |
| `studio_next` | [Listen for a request](#chat-inside-studio) on an explicitly paired Studio tab. |
| `studio_reply` | Send a progress update or finish the request with a reply or question. |
| `studio_propose` | [Build and test proposed changes](#review-proposals-before-applying) for approval in Studio. |
| `list_playtests`, `run_playtest` | [Read and replay private tests](PLAYTEST.md#save-and-rerun-over-mcp) with the same checks on the current passing build. |
| `save_playtest`, `delete_playtest` | Save or remove a test in the draft. The current test reference is required to replace or delete. |
| `playtest_game` | Send inputs to a fresh test room. Inspect positions, messages, a map and checks. Test [dialogue](PLAYTEST.md) using `KeyG` and a later `answer` step. |
| `publish_game` | Release the tested revision with explicit publishing permission. |
| `game_analytics` | Pass `game` to review [aggregate plays, return visits and sales](CREATORS.md#game-analytics) for a release you own. |
| `delete_draft` | Remove the draft and take its preview offline. |

All changes to an existing draft take `game` and `revision`. For several related changes, prefer `apply_edits`. To stage a longer series, pass `preview: false` on creation or file changes, then call `preview_game` with the final revision. Send one write request at a time per account.

### Recovery and performance

- Tool responses include `structuredContent` and JSON text. After a conflict, read the current source and reapply the intended change. An invalid operation rolls back the whole batch.
- A build error returns `isError` with the **saved** revision and diagnostics. Fix that revision. The previous working preview stays available. A client runtime fault can pause the preview until the next corrected build.
- Identical saves on ready drafts skip compilation. Identical compiled output skips reload. When server code and assets match the tested build, client changes reuse the running simulation. The sandboxed screen reconnects, so player state can reset and the browser may need a click to recapture the pointer. Editing only `update(game)` between `/*! @live-begin */` and `/*! @live-end */` in a current template can keep the same socket, players, timers and progress. Keep persistent values in the object returned by `live(previous)`. The original setup and callbacks stay in memory.
- The server smoke-tests changed rules before applying them. An in-place change requires matching compiled code outside the markers, unchanged client and assets, no worker entries, and a compiled server smaller than 256,000 characters. The room restarts after 48 in-place edits or for incompatible changes such as a new scene or modified setup. A new preview also picks up all changes.
- Preview guests earn no persistent rewards or play stats. Publishing runs the release checks again and affects new rooms. A new game starts link-only. If the hosted source or ownership changes, download your edits, reopen the hosted version in a fresh draft and merge them before publishing.

## Hosting

Use the [normal game server and sandbox setup](PLATFORM.md#games-outside-the-platforms-build). Set `PUBLIC_URL` to the externally reachable game server origin and put the canonical website first in `SITE_ORIGINS`. Set `UPLOADERS` according to who may create games. Keep the game library volume persistent, including `.drafts.sqlite` and its SQLite journal files.

Forward `/mcp` with the authorization, content negotiation and MCP headers intact, including the `WWW-Authenticate` response header. Route `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`, `/oauth/*` and `/auth/*` to the same game server. Use HTTPS outside local development. Preserve the original host and forwarded protocol. Configure Discord sign-in for the game server.

The [MCP authorization flow](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) supports dynamically registered native editors with an HTTP loopback callback, authorization code and PKCE S256. Access lasts one hour. Rotating refresh credentials expire after 30 days of inactivity. Keep `accounts.sqlite` persistent alongside the library. Pending approvals and one-minute codes live in memory, so route a login to a single server process and retry after a restart.

Forward `/uploads/editor` and its subpaths for Studio. Allow long-lived, unbuffered server-sent events on `/uploads/editor/changes`, `/uploads/editor/inspector`, `/uploads/editor/chat` and `/g/<preview-id>/live`. Route MCP requests, preview captures and Studio to the same process. Allow at least 20 seconds plus network overhead for each `studio_next` call. Only Live editors and previews subscribe. Published games do no polling for changes.

The editor accepts up to 14 MiB per JSON request, 1,000 files and 16 MiB per project, and ten drafts per account. The default preview budget is 240 builds per hour, separate from the 20 uploads per hour for releases. Development servers and administrators are exempt from the hourly budgets. The server keeps the last two preview builds and prunes their unused assets.
