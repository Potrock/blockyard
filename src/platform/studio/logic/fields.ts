import { PanelTop, Trash2, Unlink, Link2, Copy, Clipboard, Plus, Hand } from 'lucide';
import { logicScopes, logicSounds, unusedLogic, type Counter, type CounterPanel, type LogicGraph, type LogicNode } from '../../api/logic';
import type { SceneObject } from '../../api/scene';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { available, counters, destination, eligible, outputLabel, ports, scopeLabel, type Output } from './graph';
import { catalog, groups } from './catalog';
import { labelAt, locationPicker } from './preview';

type Edit = (patch: Record<string, unknown>, quiet?: boolean) => boolean;
type Options = [string, string][];
export const subtitle = (title: string) => h('h3.lg-sub', {}, title);
export const help = (body: string) => h('p.lg-tip', {}, body);
export const button = (name: string, click: () => void, shape = Plus) =>
  h<'button'>('button.studio-button', { type: 'button', onclick: click }, icon(shape, 15), name);
const field = (label: string, input: HTMLElement) => h('label.lg-field', {}, h('span', {}, label), input);
export function pick(label: string, options: Options, value: string, choose: (v: string) => void) {
  const sel = h<'select'>('select.lg-dropdown', { 'aria-label': label }, ...options.map(([value, title]) => h('option', { value }, title)));
  sel.value = value;
  sel.onchange = () => choose(sel.value);
  return sel;
}
const list = (label: string, options: Options, value: string, choose: (v: string) => void) =>
  field(label, pick(label, options, value, choose));
function text(label: string, prop: string, value: string, max: number, edit: Edit, tall = false) {
  const target = tall ? h<'textarea'>('textarea.lg-input', { rows: 3 }) : h<'input'>('input.lg-input', { type: 'text' });
  target.value = value;
  target.maxLength = max;
  target.onchange = () => {
    const change = target.value.trim();
    if (edit({ [prop]: change }, true)) value = change;
    target.value = value;
  };
  target.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      target.blur();
    }
  };
  return field(label, target);
}
function numeric(label: string, prop: string, value: number, min: number, max: number, edit: Edit, step = 1) {
  const el = h<'input'>('input.lg-input', { type: 'number', value, min, max, step });
  el.onchange = () => {
    const v = el.valueAsNumber;
    if (edit({ [prop]: v }, true)) value = v;
    el.valueAsNumber = value;
  };
  el.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.blur();
    }
  };
  return field(label, el);
}
function toggle(label: string, value: boolean, change: (v: boolean) => void) {
  const el = h<'input'>('input', { type: 'checkbox', checked: value });
  el.onchange = () => change(el.checked);
  return h('label.lg-toggle', {}, el, label);
}
function counter(g: LogicGraph, c: Counter, edit: Edit) {
  const known = counters(g);
  const fields = [subtitle('Counter')];
  if (known.length > 1)
    fields.push(
      pick(
        'Existing counter',
        known.map((v) => [v.scope + ':' + v.key, v.key + ' · ' + v.scope]),
        c.scope + ':' + c.key,
        (v) => {
          const [scope, key] = v.split(':');
          edit({ scope, key });
        },
      ),
    );
  fields.push(
    text('Key', 'key', c.key, 32, edit),
    list(
      'Who keeps it',
      logicScopes.map((v) => [v, scopeLabel[v]]),
      c.scope,
      (scope) => edit({ scope }),
    ),
  );
  if (c.scope === 'profile' || c.scope === 'world')
    fields.push(help('Saved across rounds. Progress depends on host storage and account access.'));
  return fields;
}
interface Controls {
  edit: Edit;
  fit: () => void;
  remove: () => void;
  clone: () => void;
  hud?: (c?: Counter) => void;
  preview?: () => void;
  link: (from: Output, to?: string) => void;
  unplug: (from: Output) => void;
  assistant?: (request: string) => Promise<void>;
}
export function inspector(g: LogicGraph, n: LogicNode, objects: SceneObject[], c: Controls, pending?: Output) {
  const { edit } = c;
  const info = catalog[n.type];
  const body = h(
    'div.lg-form',
    {},
    h(
      'div.lg-selected',
      {},
      h('span', { style: { color: groups[info.category] } }, icon(info.icon, 17)),
      h('strong', {}, info.name),
      tool(Copy, 'Duplicate node', c.clone),
      tool(Trash2, 'Delete node', c.remove),
    ),
    h('code.lg-id', {}, n.id),
    help(info.hint),
  );
  if (unusedLogic(g).includes(n.id)) body.append(h('p.lg-warning', {}, 'No event reaches this node. Connect an output to run it.'));
  if ('object' in n) {
    const choices = eligible(objects, n.type);
    body.append(
      list(
        'Scene object',
        choices.map((o) => [o.id, o.id + ' · ' + o.asset.split(' ')[0]]),
        n.object,
        (object) => edit({ object }),
      ),
    );
  }
  switch (n.type) {
    case 'carry':
      body.append(
        h('code.lg-id', {}, n.prop.asset),
        help(n.prop.mount === 'both' ? 'Both hands · put away from either hand' :
          (n.prop.hand === 'left' ? 'Left' : 'Right') + ' hand · ' + { support: 'Open palm', handle: 'Grip', wrist: 'Wrist', palm: 'Hand accessory' }[n.prop.mount]),
        button('Fit hand prop', c.fit, Hand),
        toggle('Show on avatar', !!n.share, share => edit({ share })),
        help('Other players can see this prop. Leave off for private clues.'),
      );
      break;
    case 'stow':
      body.append(list('Hand', [['left','Left hand'], ['right','Right hand']], n.hand, hand => edit({ hand })));
      break;
    case 'talk':
    case 'enter':
      body.append(
        numeric('Range in blocks', 'range', n.range, 0.25, n.type==='talk'?10:30, edit, 0.25),
        toggle('Once per round', n.once, (once) => edit({ once })),
      );
      break;
    case 'choice':
      body.append(
        text('Speaker', 'title', n.title, 42, edit),
        text('Question', 'text', n.text, 180, edit, true),
        text('First answer', 'yes', n.yes, 44, edit),
        text('Second answer', 'no', n.no, 44, edit),
        ...(c.preview ? [button('Preview dialogue', c.preview, PanelTop)] : []),
      );
      break;
    case 'add':
    case 'set':
    case 'check':
      body.append(
        ...counter(g, n, edit),
        numeric(n.type === 'add' ? 'Amount' : n.type === 'set' ? 'New value' : 'Minimum', 'value', n.value, -999999, 999999, edit),
        ...(c.hud ? [button('Show on HUD', () => c.hud?.({ key: n.key, scope: n.scope }), PanelTop)] : []),
      );
      break;
    case 'mark':
      body.append(text('Label', 'text', n.text, 40, edit));
      break;
    case 'award':
      body.append(
        text('Reward name', 'title', n.title, 24, edit),
        text('How to earn it', 'text', n.text, 80, edit, true),
        help('Choose a title, crown or backpack in Outfit. Signed-in players can wear it across games. Guests keep it for the visit.'),
      );
      break;
    case 'banner':
      body.append(text('Title', 'title', n.title, 42, edit), text('Message', 'text', n.text, 96, edit, true));
      break;
    case 'toast':
      body.append(text('Message', 'text', n.text, 120, edit, true));
      break;
    case 'sound':
      body.append(
        list(
          'Sound',
          logicSounds.map((s) => [s, s]),
          n.sound,
          (sound) => edit({ sound }),
        ),
      );
      break;
    case 'delay':
      body.append(numeric('Seconds', 'seconds', n.seconds, 0.1, 300, edit, 0.1));
      break;
    case 'open':
      body.append(numeric('Channel', 'channel', n.channel, 1, 30, edit), numeric('Seconds', 'seconds', n.seconds, 0.1, 3600, edit, 0.1));
      if (!objects.some((o) => o.components.some((t) => t.type === 'Latch' && t.value === n.channel)))
        body.append(h('p.lg-warning', {}, 'No latch on this channel yet.'));
      break;
  }
  body.append(subtitle('Connections'));
  const choices = available(g, n.id);
  for (const port of ports(n)) {
    const dest = destination(n, port);
    const source = { id: n.id, port };
    const label = outputLabel(n, port);
    const link = tool(Link2, 'Connect ' + label, () => c.link(source));
    link.setAttribute('aria-pressed', String(pending?.id === n.id && pending.port === port));
    body.append(
      field(
        label,
        h(
          'div.lg-connect',
          { 'data-branch': port },
          pick(
            'After ' + label,
            [['', 'End here'], ...choices.map((v): [string, string] => [v.id, catalog[v.type].name + ' · ' + v.id])],
            dest ?? '',
            (to) => (to ? c.link(source, to) : c.unplug(source)),
          ),
          link,
          dest ? tool(Unlink, 'Remove link from ' + label, () => c.unplug(source)) : null,
        ),
      ),
    );
  }
  if (c.assistant) {
    const ask = h<'textarea'>('textarea.lg-input', {
      rows: 3,
      maxlength: 700,
      placeholder: 'Describe what to change…',
      'aria-label': 'Request for assistant',
    });
    body.append(
      subtitle('Local assistant'),
      ask,
      button('Copy MCP prompt', () => void c.assistant?.(ask.value), Clipboard),
    );
  }
  return body;
}

export function panelFields(g: LogicGraph, p: CounterPanel, edit: Edit, remove: () => void) {
  const swatches = ['#ffc457', '#ff8d86', '#ad9cff', '#7fcaff', '#6ae3ad'];
  const color = h<'input'>('input', { type: 'color', value: p.color, 'aria-label': 'Custom color' });
  color.onchange = () => edit({ color: color.value });
  const shape = list(
    'Display',
    [
      ['value', 'Number'],
      ['ticks', 'Segments'],
      ['meter', 'Meter'],
    ],
    p.style,
    (style) => edit({ style, goal: style === 'ticks' ? Math.min(p.goal, 24) : p.goal }),
  );
  const body = h(
    'div.lg-form',
    {},
    h('div.lg-selected', {}, icon(PanelTop, 17), h('strong', {}, 'HUD panel'), tool(Trash2, 'Delete panel', remove)),
    text('Title', 'title', p.title, 32, edit),
    shape,
  );
  if (p.style !== 'value') body.append(numeric('Goal', 'goal', p.goal, 1, p.style === 'ticks' ? 24 : 999999, edit));
  body.append(
    h(
      'div.lg-paint',
      {},
      ...swatches.map((color) =>
        h('button', {
          type: 'button',
          title: color,
          'aria-label': 'Use ' + color,
          'aria-pressed': String(color === p.color),
          style: { background: color },
          onclick: () => edit({ color }),
        }),
      ),
      color,
    ),
    subtitle('Position · ' + labelAt(p.at)),
    locationPicker(p.at, (at) => edit({ at })),
    help('Drag the panel in the preview or choose a position above.'),
    ...counter(g, p, edit),
  );
  if (!g.nodes.some((n) => (n.type === 'add' || n.type === 'set') && n.key === p.key && n.scope === p.scope))
    body.append(h('p.lg-warning', {}, 'No rule changes this counter yet.'));
  return body;
}
