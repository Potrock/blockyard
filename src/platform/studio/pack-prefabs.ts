import { Group } from 'three';
import { Boxes } from 'lucide';
import type { AssetPack } from '../api/asset-pack';
import { inspectPrefab, packedPrefabs } from '../api/prefab';
import { h } from '../ui/dom';
import { icon } from './source';
import { Stage } from './stage';

import { details } from './pack-caption';

/** Only the selected definition owns a stage. Asset packs can include
 * dozens of nested definitions, some of which share large models. */
export function packPreview(
  host: HTMLElement,
  pack: AssetPack,
  view: 'iso' | 'front' | 'back',
  selection: string | undefined,
  choose: (id: string) => void,
  use: (id: string) => void,
  fail: (e: unknown) => void,
  label = 'Use prefab',
) {
  const items = packedPrefabs(pack);
  const select = h<'select'>(
    'select.studio-input',
    { 'aria-label': 'Preview prefab' },
    ...items.map((item) => h('option', { value: item.id, selected: selection === item.id }, item.name)),
  );
  const canvas = h<'canvas'>('canvas', { width: 768, height: 480 });
  const meta = h('span');
  const actions = h('div.pack-behaviours');
  const launch = h('button.studio-button.primary', { type: 'button', onclick: () => use(select.value) }, icon(Boxes, 15), label);
  const card = h(
    'div.pack-card.pack-prefab',
    {},
    canvas,
    h(
      'div.pack-details',
      {},
      h('small', {}, 'Prefab'),
      select,
      meta,
      actions,
      launch,
      h('span', {}, 'Review and place a copy before applying.'),
    ),
  );
  host.append(card);
  let stage: Stage | undefined;
  let frame = 0;
  function draw() {
    if (!stage) return;
    try {
      stage.draw(canvas, view === 'iso' ? -0.59 : view === 'back' ? Math.PI : 0, view === 'iso' ? 0.38 : 0.06, 1.12, 'day', 0.78);
    } catch (e) {
      fail(e);
    }
  }
  function release() {
    cancelAnimationFrame(frame);
    stage?.dispose();
    stage = undefined;
  }
  function show() {
    release();
    const item = items[select.selectedIndex];
    choose(item.id);
    canvas.setAttribute('aria-label', item.name + ' preview');
    meta.textContent = details(item);
    actions.replaceChildren(...[...item.actions, ...item.channels.map((n) => 'Channel ' + n)].map((label) => h('span', {}, label)));
    try {
      const { objects } = inspectPrefab({ definitions: pack.prefabs!, instances: [] }, item.id, [pack]);
      stage = new Stage(new Group(), [], () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(draw);
      });
      for (const o of objects) stage.addObject(o, [pack]);
      stage.fit(true);
      draw();
    } catch (e) {
      release();
      fail(e);
    }
  }
  select.onchange = show;
  show();
  return release;
}
