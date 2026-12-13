import { ArrowDown, ArrowUp, Copy, Trash2, RotateCcw, Workflow, MessageCircle, Check, CornerDownRight, WandSparkles } from 'lucide';
import { actorBody, actorGestures, actorStyles, type ActorClip, type ActorModel, type Routine } from '../../api/actors';
import type { LogicNode } from '../../api/logic';
import { PLAIN_LOOK, type CharacterLook } from '../../character/look';
import { h } from '../../ui/dom';
import { tool } from '../source';
import { button, header, hint, row, select } from '../prefab/fields';
import { nodeAt, stepNames, type ActorSession } from './session';

type Change = (fn: () => void, note?: string) => boolean;
const nice = (name: string) => {
  const text = name.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()).replaceAll('_', ' ');
  return text[0].toUpperCase() + text.slice(1);
};
const field = (name: string, input: HTMLElement) => h('label.ac-field', {}, h('span', {}, name), input);
const num = (name: string, value: number, update: (n: number) => void, step = 0.25) => {
  const input = h<'input'>('input.studio-input', { type: 'number', step, value, 'aria-label': name, inputmode: 'decimal' });
  input.onchange = () => {
    const n = input.valueAsNumber;
    input.valueAsNumber = value;
    if (Number.isFinite(n) && n !== value) update(n);
  };
  return field(name, input);
};
const text = (name: string, value: string, limit: number, update: (v: string) => void) => {
  const input =
    limit > 60
      ? h<'textarea'>('textarea.studio-input', { 'aria-label': name, rows: 3, maxlength: limit }, value)
      : h<'input'>('input.studio-input', { 'aria-label': name, maxlength: limit, value });
  input.onchange = () => {
    if (input.value !== value) update(input.value);
  };
  input.onkeydown = (e) => {
    if ((limit <= 60 || e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    }
  };
  return field(name, input);
};
const toggle = (label: string, checked: boolean, update: (v: boolean) => void) => {
  const el = h<'input'>('input', { type: 'checkbox', checked });
  el.onchange = () => update(el.checked);
  return h('label.pf-row', {}, el, label);
};

export function identity(s: ActorSession, change: Change) {
  return h(
    'div.pf-stack',
    {},
    header('Character'),
    text('Name', s.name, 32, (v) => change(() => s.actor({ name: v }))),
    h('span.pf-meta', {}, s.object.id + ' · ' + s.object.asset.split(' ')[0]),
  );
}

export type ModelPanel = 'body' | 'movement' | 'gestures';
export function modelFields(
  s: ActorSession,
  change: Change,
  panel: ModelPanel,
  fit: () => void,
  show: () => void,
  visible: boolean,
  inspect: (clip: string) => void,
) {
  const model = s.settings.model ?? {};
  const assign = (values: ActorModel) => change(() => s.actor({ model: { ...model, ...values } }));
  const { width, height } = actorBody(s.settings);
  const slots = (keys: readonly ActorClip[]) =>
    keys.map((key) => {
      const name = nice(key) + ' clip';
      const empty =
        key === 'idle' && s.file?.animation
          ? 'Default · ' + s.file.animation
          : key === 'walk'
            ? 'Use idle'
            : key === 'run'
              ? 'Use walk'
              : 'None';
      return field(
        name,
        select(name, [['', empty], ...s.animations], model.clips?.[key] ?? '', (clip) => {
          if (assign({ clips: { ...model.clips, [key]: clip || undefined } }) && clip) inspect(clip);
        }),
      );
    });
  const stack = h('div.pf-stack');
  if (panel === 'body') {
    const toggle = button(Workflow, visible ? 'Hide collision box' : 'Show collision box', show);
    toggle.setAttribute('aria-pressed', String(visible));
    stack.append(
      header('Collision box'),
      row(
        num('Width', width, (v) => assign({ width: v }), 0.05),
        num('Height', height, (v) => assign({ height: v }), 0.05),
      ),
      row(button(Check, 'Fit to model', fit)),
      toggle,
      hint('In blocks before placement scale. The feet sit at the model origin. Fit includes wide details like wings and tails.'),
      hint('Width 0.2–2 · Height 0.2–4'),
    );
  } else if (panel === 'movement') {
    stack.append(
      header('Movement'),
      ...slots(['idle', 'walk', 'run']),
      num('Stride in blocks', model.stride ?? 1.5, (v) => assign({ stride: v }), 0.1),
      hint('One loop per stride. Set travel distance so feet stay planted. Leave Walk empty to keep the idle loop.'),
    );
  } else {
    stack.append(
      header('Gestures'),
      ...slots(actorGestures),
      hint('Play a clip for each gesture used in your routine. Speak also plays when a player starts a conversation.'),
    );
  }
  return stack;
}

export function appearance(s: ActorSession, change: Change, section: 'body' | 'outfit' | 'detail') {
  const full = { ...PLAIN_LOOK, ...s.look };
  const edit = (changes: CharacterLook) => change(() => s.style(changes));
  const color = (key: keyof CharacterLook) => {
    const label = nice(key);
    const input = h<'input'>('input', { 'aria-label': label, type: 'color', value: full[key] });
    input.onchange = () => edit({ [key]: input.value });
    return h('label.ac-color', {}, input, h('span', {}, label), h('code', {}, String(full[key]).toUpperCase()));
  };
  const style = (key: keyof typeof actorStyles) => {
    const label = nice(key);
    const options = actorStyles[key].map((v: string) => [v, nice(v)] as [string, string]);
    return field(
      label,
      select(label, options, full[key], (v) => edit({ [key]: v })),
    );
  };
  const stack = h('div.pf-stack');
  if (section === 'body')
    stack.append(
      header('Face and body'),
      row(style('build'), style('face')),
      row(style('hair'), style('facialHair')),
      toggle('Curvy build', full.curvy, (curvy) => edit({ curvy })),
      color('skin'),
      color('hairColor'),
      color('eyes'),
    );
  else if (section === 'outfit')
    stack.append(
      header('Outfit'),
      row(style('top'), style('outerwear')),
      ...(full.outerwear === 'jersey'
        ? [text('Jersey number', full.jerseyNumber, 2, (jerseyNumber) => edit({ jerseyNumber }))]
        : []),
      row(style('bottom'), style('shoes')),
      color('topColor'),
      color('bottomColor'),
      color('shoeColor'),
      color('accent'),
    );
  else
    stack.append(
      header('Details'),
      row(style('hat'), style('neckwear')),
      row(style('gloves'), style('emblem')),
      color('hatColor'),
      color('gloveColor'),
      color('trim'),
      toggle('Worn clothing', full.ragged, (ragged) => edit({ ragged })),
      toggle('Hair under hat', full.hatHair, (hatHair) => edit({ hatHair })),
    );
  stack.append(button(RotateCcw, 'Reset appearance', () => change(() => s.actor({ look: undefined }))));
  return stack;
}

export function behavior(s: ActorSession, change: Change) {
  const box = h(
    'div.pf-stack',
    {},
    header('Movement'),
    num('Speed in blocks / second', s.settings.speed ?? 1.75, (speed) => change(() => s.actor({ speed })), 0.1),
  );
  const n = s.selected;
  const add = select('Add step', [['', '+ Add step'], ...Object.entries(stepNames)], '', (type) => {
    if (type) change(() => s.add(type as Routine['type']));
  });
  if (!n) {
    box.append(add, hint('Greet and Patrol components apply when there is no routine. Choose a preset or add a step to take control.'));
    return box;
  }
  const patch = (key: string, v: string | number) => change(() => s.patch({ [key]: v }));
  const controls = [];
  const parent = s.path.length ? nodeAt(s.root, s.path.slice(0, -1)) : undefined;
  if (parent && 'children' in parent) {
    const up = tool(ArrowUp, 'Move step up', () => change(() => s.reorder('up')));
    const down = tool(ArrowDown, 'Move step down', () => change(() => s.reorder('down')));
    up.disabled = s.path.at(-1) === 0;
    down.disabled = s.path.at(-1) === parent.children.length - 1;
    controls.push(
      up,
      down,
      tool(Copy, 'Duplicate step', () => change(() => s.reorder('copy'))),
    );
  }
  if (!parent || 'children' in parent) controls.push(tool(Trash2, 'Remove step', () => change(() => s.reorder('remove'))));
  box.append(header('Step', ...controls), h('strong.ac-step', {}, stepNames[n.type]));
  const val = (name: string, key: string, value: number, step = 0.25) => num(name, value, (v) => patch(key, v), step);
  if ('range' in n) box.append(val('Range', 'range', n.range));
  if ('seconds' in n) box.append(val('Seconds', 'seconds', n.seconds));
  switch (n.type) {
    case 'walk':
      box.append(
        row(val('X', 'x', n.x), val('Y', 'y', n.y), val('Z', 'z', n.z)),
        hint('Offsets from home. Click the map to move this point or drag a numbered marker.'),
      );
      break;
    case 'wander':
      box.append(val('Radius', 'radius', n.radius), hint('Choose a new destination near home each time.'));
      break;
    case 'follow':
      box.append(val('Stop distance', 'distance', n.distance), hint('Follow the nearest player until they leave range.'));
      break;
    case 'gesture':
      box.append(
        field(
          'Gesture',
          select(
            'Gesture',
            actorGestures.map((v) => [v, nice(v)]),
            n.clip,
            (v) => patch('clip', v),
          ),
        ),
      );
      break;
    case 'say':
      box.append(
        text('Line', n.text, 160, (v) => patch('text', v)),
        hint('The nearest visible player sees this line. Use Dialogue for choices.'),
      );
      break;
    case 'sequence':
      box.append(hint('Run each step in order. Start again after the last step.'));
      break;
    case 'selector':
      box.append(hint('Try branches from top to bottom. A higher branch can interrupt the current one.'));
      break;
    case 'near':
      box.append(hint('Run the child while a visible player is in range.'));
      break;
    case 'home':
      box.append(hint('Return to the character’s starting point, marked H on the map.'));
      break;
    case 'wait':
      box.append(hint('Stand still for this long before advancing.'));
      break;
    case 'face':
      box.append(hint('Turn to a visible player and hold their gaze.'));
      break;
  }
  if ('cooldown' in n) box.append(val('Cooldown in seconds', 'cooldown', n.cooldown, 0.5));
  box.append(add, hint('Adding to a group appends a child. Adding to a step inserts a sibling after it.'));
  return box;
}

export const isSpoken = (n: LogicNode) => n.type === 'choice' || n.type === 'toast' || n.type === 'banner';
export function dialogue(
  s: ActorSession,
  n: LogicNode | undefined,
  change: Change,
  advanced: () => void,
  more: (edge: 'next' | 'otherwise') => void,
) {
  const box = h('div.pf-stack', {}, header('Conversation'));
  const talk = s.talk;
  if (!talk)
    box.append(
      hint('Give players a choice when they start a conversation. Each answer can lead to a different action.'),
      button(WandSparkles, 'Start conversation', () => change(() => s.startDialogue()), true),
    );
  else {
    box.append(
      num('Talk range', talk.range, (range) => change(() => s.line(talk.id, { range }))),
      toggle('Once per round', talk.once, (once) => change(() => s.line(talk.id, { once }))),
    );
    if (n) {
      const line = (label: string, key: string, value: string, max: number) =>
        text(label, value, max, (v) => change(() => s.line(n.id, { [key]: v })));
      if (n.type === 'choice' || n.type === 'banner') box.append(line('Speaker', 'title', n.title, 42));
      if (n.type === 'toast' || n.type === 'choice' || n.type === 'banner')
        box.append(
          line(n.type === 'choice' ? 'Question' : 'Text', 'text', n.text, n.type === 'toast' ? 120 : n.type === 'banner' ? 96 : 180),
        );
      if (n.type === 'choice')
        box.append(
          line('First answer', 'yes', n.yes, 44),
          line('Second answer', 'no', n.no, 44),
          header('Ask a follow-up'),
          row(
            button(CornerDownRight, 'After first', () => more('next')),
            button(CornerDownRight, 'After second', () => more('otherwise')),
          ),
        );
    } else box.append(hint('Connect a question or a message to the Talk event in Logic.'));
  }
  box.append(
    header('Flow'),
    button(Workflow, 'Open Logic', advanced),
    hint('Connect answers to other questions, counters, waypoints, gates or rewards.'),
  );
  return box;
}

export function preview(s: ActorSession, n: LogicNode | undefined, next: (id?: string) => void, change: Change) {
  const talk = s.talk;
  if (!talk)
    return h(
      'div.ac-dialogue',
      {},
      h('strong', {}, s.name),
      hint('Add a conversation to let players speak to this character.'),
      button(MessageCircle, 'Start conversation', () => change(() => s.startDialogue()), true),
    );
  const line = n && isSpoken(n) && 'text' in n ? n.text : 'Open Logic to connect a question or a message.';
  const options =
    n?.type === 'choice'
      ? row(
          button(Check, n.yes, () => next(n.next), true),
          button(CornerDownRight, n.no, () => next(n.otherwise)),
        )
      : button(RotateCcw, 'Restart preview', () => next(talk.next));
  return h('div.ac-dialogue', {}, h('strong', {}, n && 'title' in n ? n.title : s.name), h('p', {}, line), options);
}
