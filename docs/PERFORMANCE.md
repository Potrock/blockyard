# Performance checks

Start with the area a player actually feels. A slow hub switch, a delay after **Play**, low frame rate and late multiplayer updates have different causes. The scripts below test each separately on your computer. They use disposable guest rooms bound to loopback, without a database, account or hosted game.

## Run the checks

Use the [development prerequisites](../README.md), Node 24 and an installed Chrome. Set `CHROME_PATH` to use a particular Chromium executable. The browser driver does not install a browser.

```sh
npm ci
npm run build
npm run build:server
npm run bench:games -- --verify --rounds 2 --json switches.json
npm run bench:games -- --slow --mobile --play 5 --json touch.json
npm run test:load -- --all --players 8 --seconds 10 --json rooms.json
npm run bench:characters -- --json characters.json
npm run bench:crowd -- --players 48 --frames 1200 --json crowd.json
npm run test:avatars
npm run test:visibility
```

The site and server must come from the same checkout. Rebuild after changing a game, the shared API or the engine. The scripts accept `BENCH_WEB_DIR` and `BENCH_SERVER_DIR` for separate local build folders. Run one timed check at a time. Use the same seed, game order, graphics and browser profile settings on both sides of a comparison.

### From the hub to gameplay

```sh
npm run bench:games -- --rounds 3 obby sandbox sunwake golf
npm run bench:games -- --slow --hover 380 --rounds 3
npm run bench:games -- --performance --play 8 --screenshots shots
```

- The first visit includes navigation, engine load, account setup for a guest, room initialization and the actual Play gate. The switch times start at a game card click and end when the selected game's Play button becomes enabled. The separate welcome time includes the network and room startup. Each round returns to the first game.
- `--hover 380` holds the pointer over each card for 380 ms before clicking. That delay is outside the measured interval. The default uses a direct click. `--mobile` uses taps in an 844 × 390 landscape viewport at 2× device pixel ratio.
- `--performance` selects performance mode and fixes auto quality for comparison. `--slow` also selects this mode and emulates four reported CPU cores, 2× CPU throttling, 65 ms latency, 1.75 MB/s down and 1.25 MB/s up. Chrome still uses the host machine's GPU and memory.
- `--play N` opens each selected game on its own page in the same browser context, presses Play and samples the spawn view for N seconds after a warmup. `--screenshots` saves those views. The probe records submissions to the game canvas, including shadows and effects. First draw measures the first command after Play. Frame intervals describe actual draw submissions. Neither includes display scanout, and a steady idle scene can miss expensive gameplay.
- `--enter` also selects a team, confirms deployment or readies up as appropriate. This exercises in-game cameras and characters beyond the opening menus.
- `--verify` runs a separate Chrome check with a fresh profile. It checks compact cover art, deferred avatar portraits, the engine download and both fallbacks, production entry hints, dwell cancellation, data saving, the two-card budget, local fonts, no room joins on hover, a dropped connection during setup and a successful retry.

Read `switching.initial` and `switching.data` in the JSON report to isolate time spent connecting, waiting for the room, starting workers and running long tasks. Timings are relative to navigation or a click. A negative resource start means a tap began fetching the module on pointer down. `transferred` sums completed same-origin resource transfers recorded by the page during that interval, including HTTP headers. It excludes socket traffic, cache hits, the initial HTML, unfinished requests and requests visible only to workers.

### What loads first

Direct Studio links defer the game client, engine download, room, friend activity and discovery until you leave the editor. You can open `/?studio=local` on a static build without a game server. The browser checks in `--verify` cover both paths. The Studio `--packs` run also opens a real draft link and checks that only one game connection starts after closing Studio.

On a direct visit to a built-in public game, a small entry asks for the room welcome while the browser downloads the renderer, compiles the engine and starts terrain workers. The runtime adopts that exact socket. An unused connection and uninitialized workers expire after six seconds. Hovering over a card never contacts its room. Private rooms and shard links wait for the runtime to check the destination.

The Locker and Your Games panels load when opened. A game using only built-in models skips the glTF reader. A game that needs it downloads the reader alongside the model.

For a prop assembled from several models, call `client.scene.itemsReady(...ids)` to request the whole set together. It returns false while any piece is missing. Once ready, use `client.scene.item(id)` to make each node. Block Jam and Block Ice use this for their court fixtures. The bundle check follows their built JavaScript imports to catch accidental downloads of the outdoor scenery generators.

The production site preloads the engine as a gzip stream for browsers with `DecompressionStream`. A missing or corrupt stream falls back to the ordinary Wasm file. Hosted game frames continue to use server-negotiated compression. The browser build uses Sharp to create 512-pixel WebP cards for the covers it ships. The shelf lazily loads cards and a switch keeps the card visible while the game starts. The full cover replaces it when Play is available. Uploaded images stay as provided.

Large built-in maps carry named palettes until the room assigns block IDs. The screen sends the resulting IDs and compressed runs to each worker in a single buffer. The generator indexes runs by chunk and keeps the original footprints for terrain and vegetation. Custom builders, edited layouts and layouts that are already smaller as flat arrays use the ordinary grid path. To compare both paths across the built-in layouts, run `npm run test:headless -- tests/headless/baked.ts`.

Use a real integrated GPU and phone to check sustained play. Revisit the same camera path with **F3** visible, then test movement, crowded areas, effects, resizing, leaving and rejoining. Record the device, browser, graphics settings, render size and high-percentile frame times. Do not extrapolate hardware support from a desktop viewport.

### Automatic graphics quality

Auto quality starts at the player's saved settings. When frames stay slow, it tries successively cheaper settings. It skips effects that are already disabled and resolutions above the player's chosen limit. If a browser is capped at 30 fps and changing the picture buys nothing, the controller restores the previous settings. A run of very slow frames triggers a larger adjustment. The HUD stays at the browser's native resolution.

Run `npm run test:headless -- tests/headless/quality.ts` for repeatable frame traces, including a phone starting at 70% resolution, a player already at the minimum, and recovery after a heavy scene. The fixed profiles in the game benchmark disable this adjustment so frame rates from different builds can be compared at the same resolution.

### Crowded scenes

`bench:crowd` runs the actual character kit, pose, transforms, and skinning setup on the CPU. It uses a fixed layout of walking characters at eight distances with empty hands and with two public props. Compare the same player count on the same machine. The report includes the number of mounted props and joint matrices per frame. Frame times here exclude GPU drawing, networking and world simulation.

`test:avatars` draws the same group in Chrome with WebGL2 and WebGPU. It compares pixels from full and compact skeletons on identical distant geometry, then brings the group close again. The distant body uses 17 joints. Up close the face, individual fingers, hair and clothing resume their detailed animation. Hold a prop in view while walking across the detail threshold to check that moving back and forth reuses its mount.

### Creator workflow

```sh
npm run test:studio -- --json studio.json --screenshots desktop
npm run test:studio -- --mobile --json phone.json --screenshots touch
npm run test:studio -- --connect --mobile --slow --json connect.json
npm run test:studio -- --packs --json sharing.json --screenshots sharing
npm run test:studio -- --hosted --mobile --slow --json hosted.json
```

Use `--connect` to measure signed-in MCP setup from a clean profile. The report includes navigation to the loaded project list, request count and completed resource transfer. This path must avoid starting a game, joining a room or loading the code editor and model workers. The test goes on to exercise editable prompts, reconnecting, browser consent, a focused MCP client, unsaved art, hosted previews and sign-out.

Use `--packs` to check scale measurements and original GLB preservation, share a free prefab between two temporary accounts, inspect the nested pieces, save a copy under a new pack ID, place it and rebuild the game. Combine it with `--mobile` for touch controls. All listings and games in this test stay on the disposable local service.

Use `--hosted` to create and publish a Postbird game through MCP on the disposable server. The benchmark opens it as a new guest, a returning guest and a signed-in player, then checks a private preview. It also tries a direct server link, switches back to a built-in and changes selection while the frame is still loading. It verifies that only the frame loads creator code and the surrounding hub avoids a second renderer. Set `BENCH_FRAME_DIR=dist-frame` after `npm run build:frame` to include the production precompressed files.

The JSON lists frame creation, socket connection, welcome and Play times relative to navigation. Transfer sizes count completed response bodies reported by Chrome. The `--slow` setting applies the game benchmark's CPU and network limits to the top page. Chrome may schedule the sandboxed frame and workers separately. Use these timings for comparisons on the same machine.

Use the same builds and Chrome as the game benchmark. Each run starts a disposable loopback server, in-memory accounts and an empty browser profile. It opens Studio from the hub, describes a local treasure hunt, accepts test terms, builds a Live copy, uses a scripted MCP client to propose a scene change with two-player checks, approves the diff, inspects the guest preview, invites an editor and publishes to the temporary library. A signed-out browser opens that release and verifies the in-game HUD. No model or public service is involved.

The report records elapsed time from navigation at each step. These are regression checks. They exclude human decisions, external sign-in, remote hosting latency and model time. Set `BENCH_FRAME_DIR` to exercise a separately built `dist-frame`.

### Terrain visibility

Run `npm run test:visibility` after building the engine and server. It opens a disposable Sandbox room and a loopback Vite development site, which exposes the camera for testing. It compares 32 moving viewpoints in both performance mode and high quality in Chrome WebGL. The test changes the sun angle, elevation, viewing direction and pitch between pairs. Nothing in the world advances between the two images in a pair.

The reference uses whole-section bounds and the full light frustum. The optimized draw tests each layer separately, checks for solid terrain across the entire line of sight, and keeps shadow casters that can reach visible surfaces, including objects behind the viewer. The test reports draw calls, triangles and framebuffer differences. It fails on a channel change larger than one level out of 255, on widespread differences or if the optimized pass draws as much as the reference. Use `bench:games` to measure frame times separately. Reading pixels back from the GPU distorts timing.

### Native WebGPU

```sh
npm run test:gpu
npm run test:gpu -- --software
npm run bench:games -- --webgpu --verify --enter --play 4 --json native.json
npm run bench:games -- --enter --play 4 --json default.json
```

The first command compiles the WGSL variants, binding layouts and applicable single-sample and 4× MSAA pipelines in Chrome. The second uses SwiftShader for a CPU-only compatibility check. Both use local sources and require the built WASM package. The two benchmarks use the production builds above. Omit game names to cover the catalog.

The JSON report includes `firstMs` for the first draw, `nativeMs` for the first WebGPU frame relative to Play and `startupGapMs` for the longest interval between frames before sampling. `iconDraws` counts tiny offscreen WebGL draws used to make interface icons. The probe only exempts a target up to 192 × 192 pixels with a same-frame RGBA byte readback and disposal.

With `--webgpu`, the probe waits for a connected WebGPU canvas and native draws. A missing adapter, WebGL draw on the world canvas, missing submission or copy of a WebGL frame during the measured interval fails the run. Startup may still use WebGL. `encodeMs` and `encodeP95` measure median and 95th percentile CPU time from command encoder creation through queue submission. That interval includes instrumentation overhead and excludes GPU execution. For comparison, use the same build settings, camera, display, draw distance and resolution. Check frame times and screenshots alongside draw counts.

`--webgpu --verify` also toggles the renderer during play, changes MSAA, simulates a lost device and a denied adapter, then checks recovery without rejoining. `--webgpu --slow` applies the CPU and network limits without enabling Performance mode. `--performance` uses WebGL2 and cannot be combined with `--webgpu`. With `--enter` or `--webgpu` the default play sample lasts two seconds.

### Multiplayer

```sh
npm run test:load -- --players 16 --seconds 30 --rounds 3 sandbox sunwake
```

Each named game runs in turn. The local harness connects 1–16 guests at once, requires distinct IDs in the same public room and waits for everyone to see everyone else. It sends movement inputs, decodes frame patches, checks continuing updates and disconnects all clients before the next round. Only the temporary server allows this many connections from one address. CI runs a short synchronization check for every built-in game.

Join time includes connection, welcome and the player's joined event. The report includes the slowest observed update rate, time between frames, application payload per guest after WebSocket decompression and peak process memory including the driver, server and its workers. This measures a local server with real room workers. Internet latency, deployment capacity, persistent storage and sandboxed creator games need separate checks.

### Character builds

The avatar benchmark builds one example per style plus combinations with clothing, gloves and accessories. It fingerprints both mesh detail levels, textures, joints, attachment points and hand poses before timing. Compare `fingerprints` across two JSON reports when improving performance without changing art. A deliberate change to a model should change its fingerprints. Run `npm run test:headless -- tests/headless/characters.ts` to check rig, transfer and geometry constraints.

## Keeping new games fast

- Load the working set first. Props, entities and visible gear should request their real models. Leave menus, distant levels and optional outfits off the critical path. Reuse model URLs across identical appearances.
- Card hints come from the production catalog and include only local hashed modules. A hover does not evaluate a game or start a room. Browsers reporting data saving, very low memory, slow connections or a hidden page skip speculative requests. Community uploads have their own sandbox.
- A deterministic built-in map can move generation to build time. Put a zero-argument default factory in a file ending in `.baked.ts` inside `src/games`. Return plain JSON and `Blueprint` instances. Keep randomness seeded, the palette under 256 entries and all inputs inside the trusted project. Development runs the factory. Production embeds compressed output in the client and server builds. Unedited maps stay run-length encoded until resolved against a room's actual palette. Add the factory to `tests/headless/baked.ts` so every block, unset cell, orientation and collision shape is checked. Creator uploads never run through this build step.
- The browser's optional character cache stores generated appearances with a version tied to the worker build. Unavailable storage falls back to generation. Switching rooms retires unused work. Studio shares device preferences with previews, and preview-only changes stay inside the preview.
