import type { ClientKit } from '@platform/client';
import type { SeaChart, VoyageDisplay } from '@platform/art';
import { angler } from './angler';
import { seaBreeze } from './coast';
import { display } from './display';

/** Pair with voyage() on the host. All the map geometry is local. */
export function voyageHud(plan: SeaChart): ClientKit {
  let sea: ReturnType<typeof seaBreeze>;
  let ui: ReturnType<typeof display>;
  let fishing: ReturnType<typeof angler>;
  let status: VoyageDisplay | null = null;
  return {
    name: 'island-voyage',
    setup(client) {
      sea = seaBreeze(client, plan);
      fishing = angler(client);
      ui = display(client, plan);
      client.on('voyage', data => { status = data as VoyageDisplay; });
    },
    frame(client) {
      sea.frame(status);
      fishing.frame(client.running ? status : null);
      ui.frame(client.running ? status : null);
    },
    late() { fishing.late(); },
    dispose() {
      fishing?.dispose();
      sea?.stop();
      ui?.dispose();
      status = null;
    },
  };
}
