# Build a multiplayer island adventure

Start in Studio with **Game → Island voyage** or call `create_game` from a connected local assistant.
The starter includes a furnished harbour, a guide and merchants, terrain, skiffs, encounters, a chart, fishing, food, ship upgrades and a co-op finish. Your character keeps their face and hair. Press O for the wardrobe, including your personal clothes.

## From a local assistant

A starter request to `create_game` can be as small as `{"title":"Marigold Coast","template":"isles"}`.
For a specific adventure, try this request.

```json
{
  "title": "Marigold Coast",
  "template": "isles",
  "islands": {
    "seed": 310,
    "count": 3,
    "home": "Pepper Port",
    "guide": "June",
    "introduction": "Meet me at the lanterns. We sail at sundown!",
    "endurance": 240,
    "bounty": 20,
    "stops": [
      { "name": "Twin Arches", "kind": "arch" },
      { "name": "Basil Cay", "kind": "grove" },
      { "name": "Mt. Cinnamon", "kind": "caldera" }
    ]
  }
}
```

1. Check `ready` and open the returned `play` link. Share it with the crew. Editors use `studio`. A preview runs on the host and stays separate from the public game.
2. Call `read_scene` with `game`. Each `route` entry includes the island centre and radius, kind, landing, launch, beacon, cache, fruit and timber. Coordinates are metres. The first entry is the home port. Dry ground is usually y=65. The dock extends in +Z.
3. Call `configure_islands` with `game`, the latest `revision` and e.g. `"islands":{"bounty":25,"endurance":0}`. A zero endurance turns off hunger. Set `challenges` to false for an easy treasure trail. `stops` replaces the list of overrides. Use an empty object to keep an individual stop's defaults.
4. Choose 1–16 destinations besides the port. The landmark choices are `arch`, `grove`, `caldera`, `temple`, `mill` and `lagoon`. Changing `seed` or `count` changes the route. Locations of custom objects stay absolute unless you set `moveObjects` to true. That option translates nearby objects with their old island. The visual editor defaults to following the island. Uncheck **Move objects with islands** to keep fixed coordinates. Inspect clearances after changing landforms.
5. Add characters or props using `update_scene`. Keep the other objects in that list. For your own art, call `asset_pack_guide` and `install_asset_pack`. You can use any supported original art. See [Assets](ASSETS.md) and [optional style guidance](ART.md).
6. The host tests and reloads on save. `preview:false` stages changes for a later build. `configure_islands` preserves edits inside the live rule block. If you changed the surrounding setup or map source, use `read_file` and `edit_file` instead. Check the running link before an explicit release.

See [Hands and props](HANDS.md) for the attachment API used by the fishing rod. A temporary activity can take over a grip and give it back on completion.

## In play

Use E to take the helm at the pier, steer with WASD and brake with Space. As you approach any coast use E to land. M plots a course and opens the shipyard near a dock. Cast with F from the dock or a slow skiff and press F again on the splash. R eats a ration or fish. The chart also lets a stranded player return home.

The map shows supply rafts as orange squares and currents as blue rings. Approach a flagged raft and use E to salvage coins and food. Each raft can be claimed once per voyage across the whole crew. A whirlpool slows the skiff and costs extra energy. Hold forward to escape. Offshore catches count as two fish. Reading the chart or solving a lock on dry land pauses hunger.

Recover the sunstone, gather wood, then activate the bowl at each island. Tasks are shared across the room, including puzzles. A departed sailor leaves their discoveries behind. Crew members can solve different islands simultaneously. Visiting players with accounts retain their fleet, paint, coins and completed voyages. Guests keep them for the visit. Voyage coins are local to this game.

## Build your own rules

Use `archipelago(meta, options)` from `@platform/art` for a ready-made shared world or compose it from `chart`, `islandMap`, `coastalBlocks` and `islandStructures`. `harborTown`, `coastHouse`, `coastMarket`, `coastLight`, `coastPalm` and `seaStack` return blueprints. Use `coastScenery(plan)` for batched, non-solid details. The skiff uses `sailboat(plan)`, `embark` and `sailingBoat`. Use `seaMarks(plan)` to inspect hazards and supply points. Set `currents: false` when building the archipelago to disable whirlpools. `villagers(game, people)` from `@platform/kits` gives individual actors looks, path points, greetings and player-specific dialogue.

`voyage(plan, shared, options)` from `@platform/kits` supplies the host callbacks. Its `onLight(game, player, island)` and `onComplete(game, crew)` hooks can grant your own quest rewards. Use `saveKey` to separate different fleets in a game. `voyageHud(plan)` from `@platform/client/kits` supplies the compass, controls, effects and score. These APIs work independently of Studio. The four files in a generated project are ordinary game code.

Use `read_api` with `section` set to `coast`, `routes`, `town`, `townsfolk` or `boats` to inspect the exported functions and their parameters.
