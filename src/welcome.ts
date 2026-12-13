// A small parallel entry on the built-in hub only. Ask for the selected
// game's welcome while the main thread is still downloading the renderer.
import { games } from './games/browser';
import { beginOpening, launchTarget } from './platform/client/opening';
import { loadEngine } from './platform/engine/wasm';
import { terrainWorkers } from './platform/settings';
import { prepareWorkers } from './platform/workers/pool';

const url = new URL(location.href);
const { base, given, picked } = launchTarget(url);
const selected = !url.searchParams.get('studio') && (base || given) &&
  (picked === null ? games[0] : games.find((g) => g.meta.id === picked));
if (selected) void import('./platform/runtime').catch(() => {});
if (base && selected && !url.searchParams.has('room') && !url.searchParams.has('shard') && beginOpening(base + '/' + selected.meta.id)) {
  void loadEngine().catch(() => {});
  prepareWorkers(terrainWorkers(navigator.hardwareConcurrency, false, true));
  // The entry is already hinted in the head. Request its static dependencies
  // too, in parallel with the room. Runtime.start consumes the same modules.
  void selected.load().catch(() => {});
}
