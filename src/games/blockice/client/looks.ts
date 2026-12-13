import { HeldModels } from '@platform';
import type { Client } from '@platform/client';
// Keep this small rink kit in one compressed client download. Loading its pieces
// separately costs several network round trips before the first face-off.
import bladeUrl from '../models/blade.glb?url&inline';
import blockerUrl from '../models/blocker.glb?url&inline';
import boardsUrl from '../models/boards.glb?url&inline';
import gloveUrl from '../models/glove.glb?url&inline';
import goalUrl from '../models/goal.glb?url&inline';
import lightUrl from '../models/light.glb?url&inline';
import maskUrl from '../models/mask.glb?url&inline';
import netUrl from '../models/net.glb?url&inline';
import padUrl from '../models/pad.glb?url&inline';
import puckUrl from '../models/puck.glb?url&inline';
import rinkUrl from '../models/rink.glb?url&inline';
import stickUrl from '../models/stick.glb?url&inline';

/** How the arena's pieces and the gear look on this screen (`tools/models.mjs` builds them), for `client.scene.item`. */
export function defineLooks(client: Client) {
  for (const [id, url] of [
    ['ice_puck', puckUrl],
    ['ice_rink', rinkUrl],
    ['ice_boards', boardsUrl],
    ['ice_goal', goalUrl],
    ['ice_net', netUrl],
    ['ice_stick', stickUrl],
    ['ice_blade', bladeUrl],
    ['ice_mask', maskUrl],
    ['ice_pad', padUrl],
    ['ice_glove', gloveUrl],
    ['ice_blocker', blockerUrl],
    ['ice_light', lightUrl],
  ] as const) {
    client.items.look(id, { icon: { gltf: url }, hold: { model: HeldModels.gltf(url) } });
  }
}
