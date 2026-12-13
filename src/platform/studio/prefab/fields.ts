import { Boxes, Box, RotateCw, Copy, Trash2, Move3D, ChevronRight, UserRound, Link2, X, type IconNode } from 'lucide';
import { componentChoices, components, finishes, cuts, isActor, families, type SceneObject, type ComponentName } from '../../api/scene';
import type { PrefabPart } from '../../api/prefab';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import type { PrefabSession } from './session';

export const button = (shape: IconNode, name: string, click: () => void, accent = false) => {
  const el = h<'button'>('button.studio-button', { type: 'button', onclick: click }, icon(shape, 15), name);
  if (accent) el.classList.add('pf-accent');
  return el;
};
export const row = (...items: (HTMLElement | null)[]) => h('div.pf-row', {}, ...items);
export const hint = (text: string) => h('p.pf-hint', {}, text);
export const header = (name: string, ...items: HTMLElement[]) => h('div.pf-header', {}, h('h3', {}, name), ...items);
export function option(label: string, shape: IconNode, active: boolean, click: () => void, meta = '', subtitle = '') {
  return h<'button'>(
    'button.pf-item',
    { type: 'button', onclick: click, 'aria-pressed': String(active), 'aria-label': label, title: label },
    icon(shape, 16),
    h('span.pf-caption', {}, h('strong', {}, label), subtitle ? h('small', {}, subtitle) : null),
    meta ? h('span.pf-count', {}, meta) : null,
  );
}
export const partIcon = (p: PrefabPart) => ('prefab' in p ? Boxes : isActor(p) ? UserRound : Box);
export const nameField = (text: string, value: string, onchange: (next: string) => void) => {
  const field = h<'input'>('input.studio-input', { 'aria-label': text, value, maxLength: 60, autocomplete: 'off' });
  field.onchange = () => {
    if (field.value !== value) onchange(field.value);
  };
  return field;
};
export function select(label: string, items: readonly (string | [string, string])[], value: string, onchange: (v: string) => void) {
  const options = items.map((o) => (typeof o === 'string' ? h('option', { value: o }, o) : h('option', { value: o[0] }, o[1])));
  const field = h<'select'>('select.studio-input', { 'aria-label': label, title: label }, ...options);
  field.value = value;
  field.onchange = () => onchange(field.value);
  return field;
}
function number(label: string, value: number, onchange: (v: number) => void, step: number) {
  const field = h<'input'>('input.studio-input', { 'aria-label': label, type: 'number', value, step, inputmode: 'decimal' });
  field.onchange = () => {
    const next = field.valueAsNumber;
    field.valueAsNumber = value;
    if (Number.isFinite(next) && value !== next) onchange(next);
  };
  return h('label.pf-num', {}, h('span', {}, label), field);
}
type Hooks = { change: (run: () => void) => void; edit: (id: string) => void; replace: () => void; step: number };
function assetFields(s: PrefabSession, o: SceneObject, c: Hooks) {
  const out = h('div.pf-stack');
  const [family, cut, finish] = o.asset.split(' ');
  const custom = family.includes('/');
  const replace = (asset: string) => c.change(() => s.patch({ asset }));
  const label = custom ? s.project.packs?.find((a) => a.id === family.split('/')[0]) : undefined;
  const source = [...(label?.models ?? []), ...(label?.assets ?? [])].find((v) => v.id === family.split('/')[1]);
  const styles = [];
  if (!custom) {
    styles.push(select('Part style', cuts, cut, (k) => replace([family, k, finish].join(' '))));
  }
  if (cut) {
    const current = custom ? cut : finish;
    styles.push(
      select('Part finish', Object.keys(finishes), current, (k) => replace(custom ? family + ' ' + k : [family, cut, k].join(' '))),
    );
  }
  const asset = h(
    'div.pf-source',
    {},
    icon(partIcon(o), 18),
    h('strong', {}, source?.name ?? family),
    tool(ChevronRight, 'Replace asset', c.replace, 'Replace'),
  );
  out.append(asset);
  if (styles.length) out.append(row(...styles));
  return out;
}

export function partInspector(s: PrefabSession, p: PrefabPart, c: Hooks) {
  const patch = (changes: Partial<PrefabPart>) => c.change(() => s.patch(changes));
  const controls = h('div.pf-stack');
  const nested = 'prefab' in p;
  const name = nested ? s.definitions.find((d) => d.id === p.prefab)!.name : p.asset;
  controls.append(
    header(
      'Selected part',
      tool(Copy, 'Duplicate part', () => c.change(() => s.duplicate())),
      tool(Trash2, 'Remove part', () => c.change(() => s.remove())),
    ),
    h('div.pf-id', { title: p.id }, p.id),
    nested
      ? h(
          'div.pf-source',
          {},
          icon(Link2),
          h('strong', { title: name }, name),
          tool(ChevronRight, 'Edit nested prefab', () => c.edit(p.prefab), 'Edit'),
        )
      : assetFields(s, p, c),
    h('div.pf-subtitle', {}, icon(Move3D, 14), 'Local transform'),
    h('div.pf-xyz', {}, ...(['x', 'y', 'z'] as const).map((k) => number(k.toUpperCase(), p[k], (n) => patch({ [k]: n }), c.step))),
    h(
      'div.pf-transform',
      {},
      number('Yaw', p.yaw, (yaw) => patch({ yaw }), 15),
      number('Scale', p.scale, (scale) => patch({ scale }), 0.05),
      tool(RotateCw, 'Rotate part 90°', () => patch({ yaw: (p.yaw + 90) % 360 })),
    ),
  );
  if (nested) {
    controls.append(
      number('Channel offset', p.channelOffset ?? 0, (channelOffset) => patch({ channelOffset }), 1),
      hint('Editing the nested prefab updates it everywhere. Its offset shifts local switch channels by 0–29.'),
    );
    return controls;
  }
  controls.append(header('Components'));
  if(p.actor?.routine){
    controls.append(hint('The routine controls movement and greetings. Choose Edit character to edit it.'));
    return controls;
  }
  const field = (name: ComponentName) => Object.keys(components[name])[0];
  const change = (values: SceneObject['components']) => patch({ components: values });
  for (const item of p.components) {
    const k = field(item.type);
    controls.append(
      row(
        k
          ? number(
              item.type + ' · ' + k,
              item.value,
              (value) => change(p.components.map((a) => (a === item ? { ...item, value } : a))),
              k === 'channel' ? 1 : 0.25,
            )
          : h('span.pf-hint', {}, item.type),
        tool(X, 'Remove ' + item.type, () => change(p.components.filter((v) => v !== item))),
      ),
    );
  }
  const options = componentChoices(p.asset,p.actor).filter((key) => !p.components.some((c) => c.type === key));
  if (options.length)
    controls.append(
      select('Add component', [['', '+ Add component'], ...options], '', (v) => {
        if (!v) return;
        const type = v as ComponentName;
        change([...p.components, { type, value: Object.values(components[type])[0] ?? 1 }]);
      }),
    );
  return controls;
}

export type SourceItem = { name: string; key: string; group: string; nested: boolean };
export function sources(s: PrefabSession, style: string, finish: string) {
  const assets: SourceItem[] = [];
  for (const d of s.nestable) assets.push({ key: d.id, name: d.name, group: 'Prefabs', nested: true });
  for (const pack of s.project.packs ?? []) {
    for (const model of pack.models ?? [])
      assets.push({ name: model.name, key: pack.id + '/' + model.id, group: pack.name, nested: false });
    for (const asset of pack.assets)
      assets.push({ name: asset.name, key: pack.id + '/' + asset.id + ' ' + finish, group: pack.name, nested: false });
  }
  for (const family of families) assets.push({ name: family, key: [family, style, finish].join(' '), group: 'Blockyard', nested: false });
  return assets;
}
