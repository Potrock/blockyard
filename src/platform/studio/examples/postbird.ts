import { readLogic } from '../../api/logic';
import { readScene } from '../../api/scene';
import { editLandscape, type LandBrush } from '../../art/landscape';
import { compilePack } from '../model/portable';
import { editPrefabs } from '../prefabs';
import { starter, uniforms, type Project } from '../project';
import mail from '../model/airmail.json';
import parcel from './parcel.json';
import satchel from './satchel.json';
import sign from './sign.json';

const h = 67;
const level = (x: number, z: number, to: number, radius: number, material: LandBrush['material'] = 'turf'): LandBrush => ({
  tool: 'level',
  x,
  z,
  to: { x: to, z },
  radius,
  height: h,
  shape: 'square',
  material,
});

function bay() {
  // Two clearings connected by a straight deck. These strokes become ordinary
  // editable terrain rows. The game needs no custom world builder at runtime.
  return editLandscape(undefined, {
    preset: 'coast',
    seed: 104,
    foliage: 71,
    time: 0.41,
    backdrop: 'hills',
    weather: 'petals',
    intensity: 23,
    ambience: 55,
    spawn: { x: 0, z: 10 },
    sites: [
      { id: 'causeway', kind: 'bridge', x: 0, z: -5, y: h, yaw: 90 },
      { id: 'lantern', kind: 'beacon', x: 3, z: -24, y: h },
      { id: 'mill', kind: 'mill', x: -12, z: -26, y: h },
      { id: 'post-office', kind: 'cabin', x: -8, z: 9, y: h, yaw: 90 },
      { id: 'inn', kind: 'cabin', x: 11, z: 10, y: h, yaw: 270 },
      { id: 'bakery', kind: 'cabin', x: -21, z: -18, y: h, yaw: 90 },
      { id: 'pier', kind: 'pier', x: 16, z: -1, y: 64 },
      { id: 'orchard', kind: 'orchard', x: -6, z: 1, y: h },
      { id: 'blossom', kind: 'orchard', x: 5, z: 3, y: h },
      { id: 'garden', kind: 'orchard', x: -6, z: -23, y: h },
      { id: 'lime', kind: 'orchard', x: -7, z: -13, y: h },
      { id: 'cherry', kind: 'orchard', x: 5, z: -16, y: h },
      { id: 'meadow', kind: 'orchard', x: 4, z: 14, y: h },
    ],
    brushes: [
      { tool: 'water', x: -17, z: -5, to: { x: 18, z: -5 }, radius: 6 },
      level(-4, 8, 4, 5),
      level(-12, -18, 1, 5),
      level(-2, 8, 4, 2, 'paving'),
      level(-11, -18, 1, 2, 'paving'),
      level(-3, 4, 3, 1, 'fern'),
      { tool: 'level', x: 0, z: 4, to: { x: 0, z: 13 }, height: h, material: 'trail', radius: 1 },
      { tool: 'level', x: 0, z: -14, to: { x: 0, z: -19 }, height: h, material: 'trail', radius: 1 },
      level(-12, -18, -2, 1, 'trail'),
    ],
  });
}

/** A normal Studio project. Every rule, model, landmark, outfit and linked
 * instance remains editable, including after a ZIP export or a remote remix. */
export function postbirdBay(): Project {
  const p = starter('world');
  p.id = 'postbird-bay';
  p.testPreset = 'postbird';
  p.title = 'Postbird Bay';
  p.landscape = bay();
  p.uniform = { ...uniforms.Explorer, hat: 'pilot', hatColor: '#4c3230', topColor: '#138987', accent: '#ffad39' };
  p.outfitName = 'Island post';
  p.alternatives = [
    { name: 'Air crew', uniform: { ...uniforms.Courier } },
    { name: 'My clothes', uniform: {} },
  ];
  p.reward = { slot: 'back', asset: 'airmail/satchel', size: 9.5, offset: [0, -0.5, 0], turn: 0 };
  const pack = compilePack({ ...mail, models: [...mail.models, { design: parcel }, { design: sign }, { design: satchel }] });
  p.packs = [pack];
  const delivery = pack.prefabs!.find((d) => d.id === 'delivery')!;
  const clover = delivery.parts.find((o) => o.id === 'clover')!;
  const letter = delivery.logic!.nodes.find((n) => n.type === 'carry')!.prop;
  const prop = (id: string, asset: string, x: number, z: number, yaw = 0, scale = 1, y = h) => ({
    id,
    asset,
    x,
    y,
    z,
    yaw,
    scale,
    components: [],
  });
  p.scene = readScene(
    [
      { ...clover, x: -0.76, y: h, z: 8.05, yaw: 26 },
      {
        ...prop('nell', 'Keeper Classic Harbor', -1.42, -19.65, 30),
        actor: { name: 'Nell', routine: { type: 'near', range: 6, child: { type: 'face', seconds: 2, range: 6 } } },
      },
      prop('post', 'airmail/lamp', 1.94, -18.75, -18),
      prop('parcels', 'Crate Classic Harbor', -12, -18.5, 11, 0.96),
      { ...prop('gift', 'airmail/parcel', -12, -18.5, 11, 0.72, h + 0.96), components: [{ type: 'Decoration', value: 1 }] },
      prop('post-stall', 'Stall Classic Harbor', 4.65, 6.45, -38, 1.1),
      prop('bench', 'Bench Classic Harbor', -4.75, 5.05, 62, 1),
      prop('mail', 'airmail/lamp', -3.62, 10.73, 80, 0.85),
      prop('post-sign', 'airmail/post-sign', 2.75, 5.9, -22, 0.91),
      prop('seats', 'Bench Classic Harbor', -6.3, -20.13, 4, 0.91),
      prop('market', 'Stall Classic Harbor', -16, -15.25, 122, 1),
    ],
    p.packs,
  );

  p.logic = readLogic(
    {
      nodes: [
        { id: 'welcome', type: 'start', next: 'ask-clover' },
        { id: 'ask-clover', type: 'mark', object: 'clover', text: 'Meet Clover' },
        { id: 'clover-talk', type: 'talk', object: 'clover', range: 3.4, next: 'finished' },
        { id: 'finished', type: 'check', key: 'stamps', value: 3, next: 'thanks', otherwise: 'home' },
        { id: 'thanks', type: 'toast', text: 'Clover · This is my best hatchday ever!' },
        { id: 'home', type: 'check', key: 'stamps', value: 2, next: 'unwrap', otherwise: 'posted' },
        { id: 'posted', type: 'check', key: 'stamps', value: 1, next: 'mill-hint', otherwise: 'outbound' },
        { id: 'outbound', type: 'check', key: 'letter', value: 1, next: 'out-hint', otherwise: 'hello' },
        { id: 'hello', type: 'wave', object: 'clover', next: 'offer' },
        {
          id: 'offer',
          type: 'choice',
          title: 'Clover',
          text: 'I haven’t heard from Nell all week. Will you take my letter to the lighthouse?',
          yes: 'I’ll take it',
          no: 'Maybe later',
          next: 'accept',
          otherwise: 'later',
        },
        { id: 'later', type: 'toast', text: 'Clover · I’ll keep the letter here for you.' },
        { id: 'accept', type: 'set', key: 'letter', value: 1, next: 'carry-letter' },
        { id: 'carry-letter', type: 'carry', prop: letter, share: true, next: 'mail-bell' },
        { id: 'mail-bell', type: 'sound', sound: 'pickup', next: 'out-hint' },
        { id: 'out-hint', type: 'toast', text: 'Cross the bridge to the red post box.', next: 'to-post' },
        { id: 'to-post', type: 'mark', object: 'post', text: 'Post the letter' },

        { id: 'arrive', type: 'enter', object: 'post', range: 2.35, next: 'check-post' },
        { id: 'check-post', type: 'check', key: 'stamps', value: 1, otherwise: 'check-letter' },
        { id: 'check-letter', type: 'check', key: 'letter', value: 1, next: 'deliver', otherwise: 'empty' },
        { id: 'empty', type: 'toast', text: 'No mail yet. Look for Clover across the bridge.', next: 'ask-clover' },
        { id: 'deliver', type: 'stow', hand: 'right', next: 'stamp-one' },
        { id: 'stamp-one', type: 'set', key: 'stamps', value: 1, next: 'post-bell' },
        { id: 'post-bell', type: 'sound', sound: 'pickup', next: 'post-hint' },
        { id: 'post-hint', type: 'toast', text: 'Letter delivered! Talk to Nell by the lighthouse.', next: 'to-nell' },
        { id: 'to-nell', type: 'mark', object: 'nell', text: 'Talk to Nell' },

        { id: 'nell-talk', type: 'talk', object: 'nell', range: 4, next: 'in-transit' },
        { id: 'in-transit', type: 'check', key: 'stamps', value: 2, next: 'farewell', otherwise: 'ready' },
        { id: 'farewell', type: 'toast', text: 'Nell · Give Clover my love!' },
        { id: 'ready', type: 'check', key: 'stamps', value: 1, next: 'accepted', otherwise: 'before' },
        { id: 'before', type: 'check', key: 'letter', value: 1, next: 'out-hint', otherwise: 'empty' },
        { id: 'accepted', type: 'check', key: 'surprise', value: 1, next: 'mill-hint', otherwise: 'greet' },
        { id: 'greet', type: 'wave', object: 'nell', next: 'secret' },
        {
          id: 'secret',
          type: 'choice',
          title: 'Nell',
          text: 'It’s Clover’s hatchday! I’ve been wrapping a surprise. Could you pick it up at the windmill?',
          yes: 'Keep it a secret!',
          no: 'Give me a minute',
          next: 'promise',
        },
        { id: 'promise', type: 'set', key: 'surprise', value: 1, next: 'mill-hint' },
        { id: 'mill-hint', type: 'check', key: 'surprise', value: 1, next: 'to-mill', otherwise: 'to-nell' },
        { id: 'to-mill', type: 'mark', object: 'gift', text: 'Collect the present' },

        { id: 'pickup', type: 'enter', object: 'gift', range: 2.5, next: 'is-wrapped' },
        { id: 'is-wrapped', type: 'check', key: 'stamps', value: 2, otherwise: 'promised' },
        { id: 'promised', type: 'check', key: 'surprise', value: 1, next: 'remove-gift' },
        { id: 'remove-gift', type: 'hide', object: 'gift', next: 'take' },
        {
          id: 'take',
          type: 'carry',
          share: true,
          prop: {
            asset: 'airmail/parcel',
            hand: 'right',
            mount: 'both',
            span: 0.215,
            scale: 0.287,
            angle: [0, 0, 0],
            rotation: [0, 0, 0],
            offset: [0, 0, -0.143],
          },
          next: 'stamp-two',
        },
        { id: 'stamp-two', type: 'set', key: 'stamps', value: 2, next: 'bell' },
        { id: 'bell', type: 'sound', sound: 'pickup', next: 'return' },
        { id: 'return', type: 'toast', text: 'A secret for Clover. Take it back over the bridge.', next: 'to-clover' },
        { id: 'to-clover', type: 'mark', object: 'clover', text: 'Give Clover the present' },

        { id: 'unwrap', type: 'stow', hand: 'right', next: 'clear' },
        { id: 'clear', type: 'clear', next: 'stamp-three' },
        { id: 'stamp-three', type: 'set', key: 'stamps', value: 3, next: 'cheer' },
        { id: 'cheer', type: 'wave', object: 'clover', next: 'happy' },
        { id: 'happy', type: 'banner', title: 'Happy hatchday!', text: 'Clover · Nell remembered! You made my day.', next: 'show' },
        { id: 'show', type: 'celebrate', next: 'prize' },
        { id: 'prize', type: 'award', title: 'Postbird', text: 'Deliver Clover’s letter and bring back a surprise' },
      ],
      panels: [{ key: 'stamps', title: 'Postmarks', at: 'top-left', color: '#ffbf4c', style: 'ticks', goal: 3 }],
    },
    p.scene,
    p.packs,
  );

  return editPrefabs(p, [
    {
      op: 'define',
      definition: {
        id: 'border',
        name: 'Lantern planter',
        parts: [
          { ...prop('flowers', 'Planter Classic Harbor', 0, 0, 0, 0.95, 0) },
          { ...prop('light', 'Lamp Classic Harbor', 0, -0.58, 0, 0.85, 0) },
        ],
      },
    },
    ...[
      [-2, 4, 0],
      [3, 4, 0],
      [3, -14, 180],
      [-2, -14, 180],
      [-9, -15, 180],
      [-10, -21, 0],
    ].map(([x, z, yaw], i) => ({
      op: 'place' as const,
      instance: { id: 'border-' + (i + 1), prefab: 'border', x: x + 0.5, y: h, z: z + 0.5, yaw },
    })),
  ]);
}
