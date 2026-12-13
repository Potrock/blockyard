import { ArrowLeft, CopyPlus, Crosshair, Move, Plus, RotateCw, RotateCcw, Trash2, type IconNode } from 'lucide';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { siteNames, siteLimit, dimensions, type Site } from '../../art/landscape/sites';
import { highest, lowest } from '../../art/landscape/settings';
import { field, hint, pick, sub, toggle, value } from './fields';
import type { LandSession } from './session';
import type { LandView } from './view';

export const instruction = (s: LandSession) => {
  const site = s.current;
  if (!site) return 'Tap open ground to place a ' + siteNames[s.siteKind].toLowerCase() + ' or select a landmark.';
  if (s.placement === 'move') return 'Choose a new location for ' + site.id + '.';
  if (s.placement === 'copy') return 'Choose open ground for the copy.';
  return siteNames[site.kind] + ' selected · ' + site.id;
};
export function landmarks(
  s: LandSession,
  view: LandView,
  events: {
    back: () => void;
    hide: () => void;
    changed: () => void;
    error: (message: string) => void;
  },
) {
  const { back, hide, changed, error } = events;
  const site = s.current;
  const pair = (...buttons: HTMLElement[]) => h('div.tr-pair', {}, ...buttons);
  const button = (shape: IconNode, label: string, click: () => void) =>
    h<'button'>('button.studio-button', { type: 'button', onclick: click }, icon(shape, 15), label);
  function change(f: () => void) {
    try {
      f();
      changed();
    } catch (e) {
      changed();
      error((e as Error).message);
    }
  }
  function select(id?: string) {
    s.chooseSite(id);
    if (s.current) view.pin(s.current);
    changed();
  }
  function update(patch: Partial<Site> | null) {
    change(() => {
      s.updateSite(patch);
      if (s.current) view.pin(s.current);
    });
  }
  function prepare(op: 'move' | 'copy') {
    s.placement = op;
    if (view.orbit) view.setMode(false);
    changed();
    hide();
  }
  const list = Object.fromEntries([['', 'Add a landmark'], ...s.sites.map((item) => [item.id, siteNames[item.kind] + ' · ' + item.id])]);
  const choice = pick('Selection', list, site?.id ?? '', (id) => select(id || undefined));
  const items: HTMLElement[] = [
    button(ArrowLeft, 'Back to brushes', back),
    h(
      'div.tr-seed',
      {},
      choice,
      ...(site
        ? [
            tool(Crosshair, 'Center on landmark', () => {
              view.focus(site);
              hide();
            }),
          ]
        : []),
    ),
    pick('Landmark type', siteNames, site?.kind ?? s.siteKind, (kind) => {
      if (site) update({ kind });
      else {
        s.siteKind = kind;
        changed();
      }
    }),
  ];
  const { rx, rz } = dimensions(site ?? s.target({ x: 0, z: 0 }));
  const size = rx * 2 + 1 + ' × ' + (rz * 2 + 1) + ' blocks';
  if (site) {
    const id = h<'input'>('input.tr-input', { value: site.id, maxlength: 40, 'aria-label': 'Landmark ID' });
    id.onchange = () => update({ id: id.value.trim() });
    id.onkeydown = (e) => {
      if (e.key === 'Enter') id.blur();
    };
    const y = s.ground.sites?.find((o) => o.id === site.id)?.y ?? 70;
    const position = pair(
      ...(['x', 'z'] as const).map((k) => {
        const label = 'Landmark ' + k.toUpperCase();
        return field(
          label,
          value(label, -48, 48, site[k], (v) => update({ [k]: v })),
        );
      }),
    );
    items.push(
      hint(size + ' · ' + (site.yaw ?? 0) + '° · Y ' + y),
      pair(
        button(Move, 'Move', () => prepare('move')),
        button(RotateCw, 'Rotate', () => update({ yaw: (((site.yaw ?? 0) + 90) % 360) as Site['yaw'] })),
      ),
      pair(
        button(CopyPlus, 'Copy', () => prepare('copy')),
        button(Trash2, 'Remove', () => update(null)),
      ),
      button(Plus, 'New landmark', () => select()),
      sub('Position'),
      position,
      toggle('Auto height', site.y === undefined, (v) => update({ y: v ? undefined : y })),
    );
    if (site.y !== undefined)
      items.push(
        field(
          'Landmark Y',
          value('Landmark Y', lowest, highest, site.y, (y) => update({ y })),
        ),
      );
    items.push(field('Landmark ID', id));
  } else {
    items.push(hint(size + '. ' + instruction(s)));
    const place = button(Plus, 'Place on map', () => {
      if (view.orbit) view.setMode(false);
      changed();
      hide();
    });
    place.classList.add('primary');
    place.disabled = s.sites.length >= siteLimit;
    items.push(place);
  }
  if (s.placement === 'move' || s.placement === 'copy')
    items.splice(
      1,
      0,
      button(ArrowLeft, 'Cancel placement', () => select(site?.id)),
    );
  items.push(sub('Landmarks · ' + s.sites.length + ' / ' + siteLimit));
  if (s.settings.sites !== undefined)
    items.push(
      button(RotateCcw, 'Restore preset', () =>
        change(() => {
          s.configure({ sites: undefined });
          s.chooseSite();
        }),
      ),
    );
  if (s.sites.length)
    items.push(
      button(Trash2, 'Clear landmarks', () =>
        change(() => {
          s.configure({ sites: [] });
          s.chooseSite();
        }),
      ),
    );
  return items;
}
