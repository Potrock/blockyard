/** Generator configuration shared by every worker (game structures, terraforming). */
export interface WorldGenConfig {
  flat?: number;
  void?: boolean;
  /** A void world's ground (block ids). */
  ground?: { y: number; top: number; fill: number; depth: number };
  terraforms: { x: number; z: number; radius: number; blend: number; height: number }[];
  /** A map world's land, as the engine takes it (`TerrainGen.set_map`): `palette` is JSON, block ids resolved. */
  map?: { x: number; z: number; cell: number; width: number; depth: number; heights: Uint16Array; zones: Uint8Array; water: Uint8Array; outsideHeight: number; outsideZone: number; palette: string };
  blueprints: { origin: { x: number; y: number; z: number }; size: { x: number; y: number; z: number }; data: Uint8Array }[];
  /** One buffer of room palettes and runs for a wholly baked layout. */
  packedBlueprints?: Uint8Array;
}

export type WorkerRequest =
  /** `blocks`: the game's own blocks, as the engine takes them (`set_game_blocks`). */
  | { type: 'init'; module: WebAssembly.Module; seed: number; world: WorldGenConfig; blocks: string }
  | { type: 'gen'; id: number; cx: number; cz: number }
  | { type: 'mesh'; id: number; cx: number; cz: number; region: Uint8Array };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'gen'; id: number; cx: number; cz: number; data: Uint8Array; ms: number }
  | { type: 'mesh'; id: number; cx: number; cz: number; data: Uint32Array; ms: number }
  | { type: 'error'; id: number; message: string };
