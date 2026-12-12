# Blockyard Studio

Click **+ Create** on the home page. On a small screen, tap **+**. You can make and download a project as a guest. Use a signed-in account with upload access to host a game on that server.

## The workspace

Studio opens on `server.ts`. The **Explorer** on the left lists project files and the Game, Scene, Outfit and Models views. Open several files to switch between tabs. The editor highlights TypeScript, suggests local identifiers, folds blocks and keeps separate undo history for recent tabs. The small icons above the source include search and word wrap.

The **Builder** on the right shows a rotatable map, the current template and a prompt. Expand the map for the visual editor. Drag either panel divider on desktop to resize it, or double-click to reset. The panel buttons on the top bar hide or show the sides. On a phone they open drawers. Use the left drawer for projects and the right one for Builder or Live tools.

| Shortcut | Action |
| --- | --- |
| Cmd/Ctrl + P | Search for a file or view. Use the arrow keys and Enter to open it. |
| Cmd/Ctrl + B | Toggle the explorer |
| Cmd/Ctrl + L | Focus the local idea field. Enter applies the idea and Shift+Enter starts a new line. |
| Cmd/Ctrl + F | Find text in the focused editor |
| Cmd/Ctrl + S | Save the local draft, or save and rebuild the active Live file |

## From an idea to a playable game

1. In **Builder**, try “A meadow treasure hunt with 10 hearts, a ranger outfit, red gloves and a crown called Star Grove.” Press Enter or click the up arrow, then rotate the map to see the spawn and objectives. The cyan marker marks the start.
2. In **Game**, pick a template, a theme and a count. A treasure hunt is cooperative. Sky parkour and gate races track each player's checkpoints separately. Rover relay uses a shared circuit and a remote-control vehicle. All four support multiplayer, a finish reward and another round.
3. In **Outfit**, start with a preset or **Own clothes**. Mix pieces, choose colours, and check them on your character. **Player’s own** leaves the style to the player. Drag the preview to turn it, switch between body, face and hands, or see the same outfit under different lights. **Preview** plays gestures and compares nearby and distant geometry.
   Use **+ Outfit** to copy the current look and edit a new choice. Give each one a name. With two or more outfits, players choose when they join and can press **O** or **D-pad up** to switch. Include an **Own clothes** option if you want people to play in their usual outfits.
4. Pick a **Completion reward**. A title appears below a player's name. A crown or backpack fits the shared rig. Try the reward on, then take it off to see the ordinary game outfit again. Finishing awards it to the signed-in player. For a co-op hunt, everyone playing earns it. They can choose it in the Locker in games that allow its slot.
5. In **Code**, edit the game's TypeScript. Use **Download ZIP** for a backup or local work. With upload access, **Upload…** takes the ZIP to **Your games** for review. Check the ID before submitting. Uploading an existing ID you own creates a new version of that game. A new game starts as link-only. Choose **Play it** to join.

The idea field matches a small vocabulary locally. Try “a midnight race with 12 gates” or “a sunset parkour with 6 jumps and a backpack”. It recognizes the four templates (try “a rover relay with 6 pads”), themes, counts from 4 to 16, outfit presets, some colour phrases, rewards and a name after “called” or “named”. This local field sends no text to an AI service. Hosts can enable a separate assistant in **Live**. Use the code editor for custom rules.

### Build a scene

Open **Example scene** at the foot of Explorer for a separate copy of **Lantern Square**. Select an object in the map or the inspector. Drag it across the grid, set its height, turn it, change its scale or duplicate it. Drag the background to orbit. Use **Frame all** to see the entire scene. **Undo** and **Redo** apply to this visit to Scene.

Search for an object in the library. The two menus choose its style and finish. Click the thumbnail to add it, then use **+ Add component**. Try a **Rover** with **Remote**, or add **Patrol** to a **Guide**. The viewport animates greetings, lifts and spinning models. Test collisions, player controls and triggers in the live game. See [objects, physics and examples](CREATORS.md).

Studio uses WebGL by default. **WebGPU** in the viewport switches the map, scene and GLB viewer on supported devices. Outfit previews keep their regular renderer. Performance mode reduces map geometry, resolution and animation rate. Pause the preview for a static view.

### Local and remote drafts

Open **Live** to start a server-side copy, edit a hosted game you own or resume a remote project. **Save & reload** updates the preview. **Publish…** releases a tested version. See [Live editing with Studio and MCP](REMOTE.md) to connect an assistant, work across devices and recover from build errors.

- Local drafts live in this browser's local storage. Use the **+** beside Explorer to start another and the folder menu to switch. If the browser blocks storage or runs out of space, download a ZIP before closing the page. Clearing site data removes local drafts. The **Open ZIP** folder icon beside Explorer restores an exported project as a separate draft, including edits made outside Studio. Use a Studio ZIP with the original file layout, up to 4 MB uncompressed.
- A dot beside a local filename means you edited it. In Live, the dot marks unsaved changes. Studio preserves manually edited files. Scene changes can still regenerate setup if the only edits in `server.ts` are inside the marked live rule block. Custom changes elsewhere in that file require a manual merge. The **Use generated file** reset arrow replaces just the open file after confirmation. Check related files together when changing templates.
- The map and outfit previews use project settings. Your source edits run through the regular game packaging and isolated hosting path. Studio never evaluates the source in the editor page.
- **Models** reads a self-contained GLB up to 16 MB from the device. Choose a clip and drag the timeline to stop at a pose. Turn and zoom the model, change the lighting and select a material to try a different tint, roughness or metalness. **Reset material** restores that material. These are temporary inspection controls. The original file stays on the device and the ZIP contains the four source files and the visual settings in `blockyard.studio.json`.

### Pairing with a coding assistant

Select **Connect MCP** in the toolbar. Choose Codex or Claude Code, run the copied command and approve access in your browser. Your assistant can create a game, work on the same files you see in **Live** and return its Play and Studio links. Passing builds are hosted automatically. Manage connections under **Editor access**. [Connection instructions and tool reference](REMOTE.md#connect-a-coding-assistant).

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
