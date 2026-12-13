import { HeldModels } from '@platform';
import type { Client } from '@platform/client';
// These four small models appear together on the first frame. Ship them
// with the selected game's compressed client, as the rink does.
import ballUrl from '../models/ball.glb?url&inline';
import courtUrl from '../models/court.glb?url&inline';
import hoopUrl from '../models/hoop.glb?url&inline';
import netUrl from '../models/net.glb?url&inline';

/** How the arena's pieces look on this screen (`tools/models.mjs` builds them), for `client.scene.item`. */
export function defineLooks(client: Client) {
  for (const [id, url] of [
    ['jam_ball', ballUrl],
    ['jam_hoop', hoopUrl],
    ['jam_net', netUrl],
    ['jam_court', courtUrl],
  ] as const) {
    client.items.look(id, { icon: { gltf: url }, hold: { model: HeldModels.gltf(url) } });
  }
}
