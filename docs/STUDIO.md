# Blockyard Studio

Click **+ Create** on the home page. On a small screen, tap **+**. You can make and download a project as a guest. Use a signed-in account with upload access to host a game on that server.

Bookmark `/?studio=local` to go straight to your local workspace. A static site without a game server still lets you design, import and download projects. To host a multiplayer preview or edit with a connected assistant, open Studio on a site with a game server.

On your first visit, choose a template or type an idea in **New game**. Try “A meadow treasure hunt with 8 hearts called Orchard Trail”. Select **Open locally** to keep editing on this device. **Playtest online** saves a local draft and builds a separate Live copy. Anyone with its play link can join. Sign in and review the upload terms if prompted. Visiting a Studio link never starts a local upload by itself.

**Postbird Bay** is a playable delivery story. Choose it or describe a delivery quest. Try **Edit script** in Builder to change Clover's note. Open **Scene → Logic → Script** to follow a reply into the [visual rules](LOGIC.md). The island, linked gardens, outfits and animated models are ordinary project data. **Playtest online** also creates a private two-player test. Run it from **Playtest → Tests**.

Use **+** beside Explorer or search **New game** with Cmd/Ctrl+P to start another project. If the ID is already in your Live projects, choose between opening that draft and creating a separate copy.

Choose **Game → Open world** to [sculpt a landscape](TERRAIN.md), add landmarks and set spawn. In the World panel choose [weather and ambient sound](WEATHER.md), enable flight or building, and decide if public builds persist.

Choose **Game → Island voyage** for a [co-op archipelago](VOYAGE.md). Change the island seed, edit each destination, and tailor the guide and survival rules. In **Scene**, choose **Place objects near** to add your own models on that island. Frame the island again to see its landmarks.

Open **Scene → Prefabs** to [save reusable groups](PREFABS.md) with nested parts and local events, place linked copies or move them between games.

Choose **Scene → Add character** to [dress an inhabitant, edit a walking route and write branching dialogue](ACTORS.md). Select an existing character and choose **Edit character** to change it. Try the conversation in Playtest with **G**, D-pad left or the touch prompt.

Choose **Scene → Logic** for [visual rules, branching conversations and HUD panels](LOGIC.md). You can also ask your local assistant to edit the graph with Blockyard MCP.

## The workspace

The local code editor starts on `server.ts`. The **Explorer** on the left lists project files and the Game, Scene, Outfit and Models views. Open several files to switch between tabs. The editor highlights TypeScript, suggests local identifiers, folds blocks and keeps separate undo history for recent tabs. The small icons above the source include search and word wrap.

The **Builder** on the right shows the view from spawn, the current template and a prompt. Expand the preview for the visual editor. Drag either panel divider on desktop to resize it, or double-click to reset. The panel buttons on the top bar hide or show the sides. On a phone they open drawers. Use the left drawer for projects and the right one for Builder or Live tools.

In **Game** or **Scene**, switch between **Map** to arrange objects and **Player** to check the sight line from spawn. Click the player view and drag to look around. Use WASD to move, Q and E for height, and Home to return to spawn. The arrow keys turn the camera. Phones have on-screen movement controls. In **Scene**, tap a prop in player view to inspect it. The camera can fly through walls and never moves the game's actual spawn. Choose **Auto** lighting to follow the starting time. Use **Playtest** to see player animations, physics, weather and custom code in action.

| Shortcut | Action |
| --- | --- |
| Cmd/Ctrl + P | Search for a file or view. Use the arrow keys and Enter to open it. |
| Cmd/Ctrl + B | Toggle the explorer |
| Cmd/Ctrl + L | Focus the local idea field or open Assistant in Live. Use the toolbar if your browser reserves this shortcut. |
| Cmd/Ctrl + F | Find text in the focused editor |
| Cmd/Ctrl + S | Save the local draft, or save and rebuild the active Live file |

Open **Scene → Hand props** to [try a prop in first person](HANDS.md). Use the sample lantern or install your own GLBs or voxel recipes in **Scene → Asset packs**. This works in local and live scene editors.

## From an idea to a playable game

1. In **Builder**, try “A meadow treasure hunt with 10 hearts, a ranger outfit, red gloves and a crown called Star Grove.” Press Enter or click the up arrow, then rotate the map to see the spawn and objectives. The cyan marker marks the start.
2. In **Game**, pick a template, a theme and a count. A treasure hunt is cooperative. Sky parkour and gate races track each player's checkpoints separately. Rover relay uses a shared circuit and a remote-control vehicle. All four support multiplayer, a finish reward and another round. Open **Edit course** to [move the objectives](COURSES.md), inspect them in 3D and choose your own palette. The same editor is available in **Scene**. For a live draft, press **Apply**, then **Save & reload** to update the hosted game.
3. In **Outfit**, start with a preset or **Own clothes**. Mix pieces, choose colours, and check them on your character. **Player’s own** leaves the style to the player. Drag the preview to turn it, switch between body, face and hands, or see the same outfit under different lights. **Preview** plays gestures and compares nearby and distant geometry.
   Use **+ Outfit** to copy the current look and edit a new choice. Give each one a name. With two or more outfits, players choose when they join and can press **O** or **D-pad up** to switch. Include an **Own clothes** option if you want people to play in their usual outfits.
4. Open **Choose reward** in Outfit, or **Locker reward** in Scene. Try a title, crown, backpack or [a wearable made from your own asset](REWARDS.md). Preview it on different builds and rotate to check the fit. In a released co-op hunt, everyone playing can earn the item and signed-in players keep it across games that show its slot.
5. In **Code**, edit the game's TypeScript. Use **Download ZIP** for a backup or local work. With upload access, **Upload…** takes the ZIP to **Your games** for review. Check the ID before submitting. Uploading an existing ID you own creates a new version of that game. A new game starts as link-only. Choose **Play it** to join.

The idea field matches a small vocabulary locally. Try “a midnight race with 12 gates” or “a sunset parkour with 6 jumps and a backpack”. It recognizes the four templates (try “a rover relay with 6 pads”), themes, counts from 4 to 16, outfit presets, some colour phrases, rewards and a name after “called” or “named”. This local field sends no text to an AI service. Hosts can enable a separate assistant in **Live**. Use the code editor for custom rules.

### Build a scene

Open **Example scene** at the foot of Explorer for a separate copy of **Lantern Square**. Select an object in the map or the inspector. Drag it across the grid, set its height, turn it, change its scale or duplicate it. Drag the background to orbit. Use **Frame all** to see the entire scene. **Undo** and **Redo** apply to this visit to Scene.

Search for an object in the library. The two menus choose its style and finish. Click the thumbnail to add it, then use **+ Add component**. Try a **Rover** with **Remote**, or add **Patrol** to a **Guide**. The viewport animates greetings, lifts and spinning models. Test collisions, player controls and triggers in the live game. See [objects, physics and examples](CREATORS.md).

### Use your own art

Open **Scene → Asset packs** and drop in one or more self-contained GLB files or a JSON pack. Preview the models and choose animation clips. Choose **Add to project**, then click a thumbnail in the scene library to place it. GLBs keep their authored materials and pivot. They are decorative props and support **Spin** and **Lift**. The style and finish menus apply to voxel designs.

**Export** saves a portable pack. **Upload privately** saves one to your account and **Browse library** opens packs from Studio or your connected assistant. A project keeps an independent copy of its packs. Anyone with project source access can read installed assets. Reinstall a pack to pick up changes from the library.

For an imported GLB, choose [Voxel copy](MODELS.md#make-a-voxel-copy) to compare it with a paintable version. You can keep both in the same pack.

Open [Model Studio](MODELS.md) with **New model pack**, **Edit model** or **Animate a copy**. Use the timeline to check a joint's motion and the JSON view to exchange editable model source with an assistant.

In **Creator guide**, get the local upload script, copy a prompt or download the [optional style guide](ART.md). See [Make an asset pack](ASSETS.md) for a walkthrough.

Studio uses WebGL by default. **WebGPU** in the viewport switches the map, player view, scene and GLB viewer on supported devices. Outfit previews keep their regular renderer. Performance mode skips directional shadows and lowers resolution and animation rate. Pause the preview for a static view.

The running game has its own **Settings → Graphics → WebGPU renderer** switch. The Playtest inspector reports which renderer drew the scene. [Capture a frame](PLAYTEST.md#see-the-rendered-game) to examine the same frame and counters through MCP.

### Reuse an interaction

Choose **Tidekeeper crossing → Use prefab** in Asset packs. Inspect the parts and events, then **Place copy → Apply**. Stand by Tavi and press **G** in play to try both answers. You can also choose **Add to project** and pick a definition from **Prefabs → From packs** later. **Export pack** in Prefabs saves a [portable interaction](ASSETS.md#share-a-playable-prefab) with the art it uses.

### Share or find a pack

Open **Scene → Asset packs → Marketplace**. Search by model, creator or pack name. Choose a release to see its contents and terms. **Copy for MCP** prepares a request with that exact version for your connected assistant. You can also get the pack directly in Studio, then choose **Add to project**. [Learn how to share your own files and manage updates](ASSETS.md#share-or-acquire-a-pack).

### Start from a shared game

Choose **Live → Remix a game**. Select a release and name your copy. You get a separate draft with a hosted play link and credit to the original author. Use **Remix settings** on a game you have published to [share a specific release](REMIX.md).

### Local and remote drafts

Open **Live** to start a server-side copy, edit a hosted game you own or resume a remote project. **Save & reload** updates the preview. **Publish…** releases a tested version. See [Live editing with Studio and MCP](REMOTE.md) to connect an assistant, work across devices and recover from build errors.

- Local drafts stay in this browser. Studio uses IndexedDB for larger drafts and local storage for small drafts. Use the **+** beside Explorer to start another and the folder menu to switch. If the browser blocks storage or runs out of space, download a ZIP before closing the page. Clearing site data removes local drafts. The **Open ZIP** folder icon beside Explorer restores an exported project as a separate draft, including edits made outside Studio. Use a Studio ZIP with the original file layout, up to 16 MiB compressed and uncompressed, including original GLBs under `packs/`.
- A dot beside a local filename means you edited it. In Live, the dot marks unsaved changes. Studio preserves manually edited files. Scene changes can still regenerate setup if the only edits in `server.ts` are inside the marked live rule block. Custom changes elsewhere in that file require a manual merge. The **Use generated file** reset arrow replaces just the open file after confirmation. Check related files together when changing templates.
- The map and outfit previews use project settings. Your source edits run through the regular game packaging and isolated hosting path. Studio never evaluates the source in the editor page.
- **Models** reads a self-contained GLB up to 16 MB from the device. Choose a clip and drag the timeline to stop at a pose. Turn and zoom the model, change the lighting and select a material to try a different tint, roughness or metalness. **Reset material** restores that material. These are temporary inspection controls. To include the file in your project and ZIP, import it through **Scene → Asset packs**.

### Choose a game cover

Open **Game → Game cover** in a local project. Choose **Use 3D view** to frame the scene you have open, or select a JPEG, PNG or WebP from your device. In a hosted project, **Live → Playtest → Cover** can take a picture of your running game. These controls work without giving an assistant access to the screen.

Drag the picture or use the arrow keys, then zoom to set the crop. The hub also uses this picture as a wide banner, so keep the subject near the middle and leave space for the title on the left. **Save cover** writes a 960 × 540 JPEG to the draft. **Remove cover** returns to the default artwork. Publish a new version when the change is ready for players.

### Playing and recovering changes

In **Live**, choose **Playtest** to play your last working preview as a guest. **Split editor** keeps your source and running game side by side. **Tests** opens a [test editor](PLAYTEST.md#save-a-test-in-studio) for up to four guests. Choose a preset, set each player's controls and add checks to any step. Click **Run** to inspect paths and player state. A failed check selects the first problem. **Save** makes a test available to your other editors and paired local clients. **Ask assistant** attaches the test and checkpoint to an unsent request for review.

Choose **Version history** beside the build badge to compare saves. The owner can restore one file or an entire draft, including an earlier model. A restore creates a new save. Review the preview before publishing. See [Compare and recover saves](REMOTE.md#compare-and-recover-saves).

After publishing, choose **Game analytics** to inspect the [release and retention report](CREATORS.md#game-analytics).

### Pairing with a coding assistant

Start from **New game** or open a **Live** draft. **Connect MCP** carries your idea and chosen template into the game prompt, or selects the open Live project. Choose **Art** to try a prop in both hands before saving a pack. **Use Blockyard art guide** is optional. The prompt is editable. Choose **Copy prompt** and paste it in your connected client when ready. **Refresh** finds drafts the assistant creates. Save a copy of any edits you want to keep before you leave setup.

Select **Connect MCP** in the toolbar. Choose Codex or Claude Code, run the copied command and approve access in your browser. Your assistant can create a game, work on the same files you see in **Live** and return its Play and Studio links. Passing builds are hosted automatically. Manage connections under **Editor access**. [Connection instructions and tool reference](REMOTE.md#connect-a-coding-assistant).

On a saved **Live** draft, open **Assistant → Copy pairing prompt** and paste it into a connected client. When Studio shows **Listening**, send requests here while you edit or play. Attach a saved file location with the paperclip, or pick an object in **Scene → Ask via MCP → Ask in Studio**. The client must stay open and call the chat tools. [Pairing, privacy and controls](REMOTE.md#chat-inside-studio).

For a review before saving, turn on **Propose**. This asks your client to use [reviewable proposals](REMOTE.md#review-proposals-before-applying). Studio can show the exact files and a playtest of the proposed build. You can apply them together or decline. This preference leaves the client's existing editor permissions unchanged.

In **Code**, **Copy for AI** puts all four source files and a short description of the platform on your clipboard. Nothing is sent automatically. Paste the brief into a coding assistant, ask for the changes you want, then review and paste the changed files back into Studio. Keep a ZIP of the draft before large edits.

### How the project works

| File | What to change |
| --- | --- |
| `meta.ts` | Game ID, title, directory tags, uniform, achievements and portable cosmetic definitions |
| `shared.ts` | The block map, objective coordinates, spawn and shared gameplay settings |
| `server.ts` | Progress, victory, rewards, respawn, HUD and restart logic |
| `client.ts` | Presentation kits and local art |

A single outfit becomes the game's `uniform`, worn by everyone on entry. Multiple outfits become a `wardrobe` with the public `outfitPicker` kit. The first outfit is the default and all choices are open to everyone.

For teams or restricted outfits, handle selection in your own game logic. Use **Copy setUniform code** in the outfit editor, then call `player.setUniform(...)` when the player joins a side. Set the same outfits in `meta.wardrobe` to make them visible in the Locker. The game decides which outfits are unlocked. Use `player.animate('victory')` when someone finishes.

See [the platform guide](PLATFORM.md#avatars-and-cosmetics) for the layering rules, [the rig guide](HUMANOID.md) for animation and [games outside the platform build](PLATFORM.md#games-outside-the-platforms-build) for local tooling.
