# Tasks to give your coding assistant

Choose a task, then change the subject, colours or game. The assistant can read the included files from this folder. With a connected Blockyard MCP server, it can also inspect assets, build a private game and check a live preview. Tell it which project to work on and whether to save changes.

## Make an original prop

> Design a little blue surveyor's lantern for a coastal adventure. Use the construction of pocket.json and the optional proportions in docs/ART.md as references. Give it a distinct silhouette, brass feet and a teal glass chamber. Put it in a new JSON pack. Use preview_asset_pack with reference set to the lantern ID. Show me the front and side beside an avatar, then tell me the size in metres. Pass the same unsaved pack to preview_hands with a lantern in each hand and pose "all". Wait for my approval before saving or installing.

## Keep my own style

> Use my supplied GLB in a new private pack. Keep the geometry, pivot, textures and animation. Review scripts/assets.mjs and run it locally with --authorize and my Blockyard MCP address. Give me the browser link to approve the pack. Keep credentials and model bytes out of chat. Check the triangle count and animation names. Use preview_asset_pack with reference set to the model ID to show its size and pivot beside the avatar. With preview_hands, fit it to an open palm. Show me idle, running and jumping in both orientations. Save the hand fit with the pack. Leave all games unchanged.

## Build a private game

> Create a new private hunt named Tideglass. Install my lantern pack. Fit it to the right hand and let other players see it. Show me a screenshot from the running game. Playtest with two players and check that one player picking up a heart advances the team score. Give me the preview and Studio links. Keep it private.

## Carry a wide prop

> Make a serving tray with three little cakes in the style of my café. Use post.json as an example of a two-handed fit. Show me a preview with both palms underneath while walking and jumping, then check it in portrait. Save the fit with the pack. Install it in a new private project and show me how another player sees it.

## Make a safe revision

> Read my current game in Studio and use the latest revision for changes. Make the lantern smaller while preserving the hand contact. Keep the other hand and any custom code. Compare the before and after with preview_hands, apply the complete list with configure_hands, then repeat the test and show me the result.

The [remote editing guide](docs/REMOTE.md) lists the tools. Use `read_api` with `section: "hands"`, `"asset_guide"` or `"model_studio"` for the current server's examples.
