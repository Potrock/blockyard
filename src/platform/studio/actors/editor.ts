import {
  ArrowUpFromDot,
  Box,
  Camera,
  Check,
  ChevronRight,
  Clipboard,
  Footprints,
  Focus,
  Hand,
  Layers3,
  ListTree,
  LocateFixed,
  MessageCircle,
  MessageSquareText,
  Minus,
  Palette,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Route,
  Shirt,
  Smile,
  Undo2,
  UserRound,
  Workflow,
  X,
} from 'lucide';
import { h } from '../../ui/dom';
import { actorGestures } from '../../api/actors';
import type { SceneObject } from '../../api/scene';
import type { LogicGraph } from '../../api/logic';
import type { Project } from '../project';
import { avatarLook, type Avatar } from '../../avatar';
import { PLAIN_LOOK } from '../../character/look';
import { icon, tool } from '../source';
import { button, header, hint, option, select } from '../prefab/fields';
import { ActorSession, branches, recipes, roles, stepNames } from './session';
import { ActorView } from './view';
import { appearance, behavior, dialogue, identity, isSpoken, modelFields, preview, type ModelPanel } from './fields';
import '../prefab/prefab.css';
import './actors.css';

type Mode = 'look' | 'routine' | 'dialogue';
type Section = 'body' | 'outfit' | 'detail';
type Options = { creating?: boolean; lean: boolean; avatar?: Avatar; prefab?: string; revision?: () => string | undefined };
const setOn = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));
const same = (path: number[], other: number[]) => path.join('.') === other.join('.');

export function openCharacter(
  host: HTMLElement,
  p: Project,
  id: string,
  opt: Options,
  commit: (o: SceneObject, logic?: LogicGraph) => void,
) {
  const s = new ActorSession(p, id, opt.creating);
  const dialog = h<'dialog'>('dialog.prefab-editor.actor-editor', { 'aria-label': 'Character editor' });
  const library = h('aside.pf-library', { 'aria-label': 'Character library' });
  const inspector = h('aside.pf-inspector', { 'aria-label': 'Character inspector' });
  const info = h('span.pf-status', { role: 'status' });
  const count = h('span.pf-stat');
  const status = h('div.pf-foot', {}, info, count);
  let mode: Mode = 'look',
    modelPanel: ModelPanel = 'body',
    section: Section = 'outfit',
    current: string | undefined;
  const portrait = new ActorView(s, !!opt.prefab, opt.lean, {
    choose(path) {
      s.select(path);
      draw();
    },
    place(value, path) {
      if (path || s.selected?.type === 'walk') change(() => s.patch(value, path ?? s.path));
      else change(() => s.addPoint(value));
    },
    failed() {
      note('Preview unavailable. Your changes are still editable.', true);
    },
  });
  const name = h('span.pf-project');
  const look = tool(Palette, 'Look', () => tab('look'), 'Look');
  const route = tool(Route, 'Routine', () => tab('routine'), 'Routine');
  const talk = tool(MessageCircle, 'Dialogue', () => tab('dialogue'), 'Dialogue');
  const tabs = h('div.pf-inset.ac-tabs', {}, look, route, talk);
  const undo = tool(Undo2, 'Undo character change', () => history(false));
  const redo = tool(Redo2, 'Redo character change', () => history(true));
  const copy = tool(Clipboard, 'Copy character request', () => void request());
  const save = button(Check, 'Apply', apply, true);
  const top = h(
    'div.pf-top',
    {},
    h('div.pf-title', {}, icon(UserRound, 18), 'Character'),
    name,
    h('span.pf-space'),
    opt.revision ? copy : null,
    undo,
    redo,
    h('i'),
    save,
    tool(X, 'Close character editor', leave),
  );
  const left = tool(ListTree, 'Character options', () => drawer('library'), 'Options');
  const right = tool(PanelRight, 'Character properties', () => drawer('inspector'), 'Inspect');
  const bottom = h('div.pf-compact', {}, left, right);
  const bar = h('div.pf-bar', {}, tabs, h('span.pf-space'));
  const overlay = h('div.ac-overlay');
  const zoom = h('div.pf-inset.pf-zoom');
  const stage = h('div.pf-viewport.ac-viewport', {}, portrait.canvas, overlay, zoom);
  const center = h('div.pf-center', {}, bar, stage);
  const shade = h('button.pf-curtain', { 'aria-label': 'Hide character panel', onclick: () => drawer('') });
  dialog.append(top, h('div.pf-body', {}, center, shade, library, inspector), bottom, status);
  const lighting = select('Character lighting', ['Day', 'Dusk', 'Cool'], 'Day', (key) => {
    portrait.light = key === 'Cool' ? 'cool' : key === 'Dusk' ? 'dusk' : 'day';
    portrait.refresh();
  });
  function inspectClip(v: string) {
    portrait.pose = v;
    poses.value = v;
    if (v && !portrait.playing) motion();
    for (const el of library.querySelectorAll<HTMLButtonElement>('[data-clip]')) setOn(el, el.dataset.clip === v);
    portrait.refresh();
  }
  const poses = select(
    s.file ? 'Preview clip' : 'Preview gesture',
    s.file
      ? [['', 'Rest pose'], ...s.animations]
      : [['', 'Idle'], ...actorGestures.map((k) => [k, k[0].toUpperCase() + k.slice(1).replaceAll('_', ' ')] as [string, string])],
    portrait.pose,
    inspectClip,
  );
  const play = tool(Play, s.file ? 'Play clip' : 'Play gestures', motion);
  if (s.file && !s.animations.length) play.disabled = poses.disabled = true;
  const face = tool(Camera, 'Close-up', () => {
    portrait.close = !portrait.close;
    setOn(face, portrait.close);
    portrait.refresh();
  });
  const fit = tool(Focus, 'Frame view', () => portrait.fit());
  const out = tool(Minus, 'Zoom map out', () => portrait.zoom(0.8)),
    inside = tool(Plus, 'Zoom map in', () => portrait.zoom(1.25));
  const go = tool(Workflow, 'Open logic graph', () => void advanced(), 'Logic');
  const waypoint = tool(
    Plus,
    'Add waypoint',
    () => {
      if (change(() => s.addPoint())) portrait.fit();
    },
    'Point',
  );
  const stack = h('div.pf-inset.ac-preview', {}, poses, play);
  const framed = h('div.pf-inset.ac-framed', {}, face, fit);
  bar.append(lighting);
  function motion() {
    const active = (portrait.playing = !portrait.playing);
    setOn(play, active);
    play.replaceChildren(icon(active ? Pause : Play));
    portrait.refresh();
  }
  function drawer(next: '' | 'library' | 'inspector') {
    dialog.dataset.drawer = next;
    setOn(left, next === 'library');
    setOn(right, next === 'inspector');
  }
  function tab(next: Mode) {
    mode = next;
    current = undefined;
    drawer('');
    note();
    library.scrollTop = 0;
    inspector.scrollTop = 0;
    draw();
  }
  function note(text = '', error = false) {
    info.textContent =
      text ||
      (mode === 'look'
        ? s.file
          ? 'Drag to turn · Set the collision box or map animation clips'
          : 'Drag the preview to turn · Choose an outfit or customize individual pieces'
        : mode === 'routine'
          ? 'Click to set a point · Drag markers to move them · Drag the map to pan · H marks home'
          : 'Choose an answer to preview a branch · Open Logic to change its actions');
    info.classList.toggle('pf-error', error);
  }
  function history(forward: boolean) {
    if (forward ? !s.canRedo : !s.canUndo) return;
    change(() => (forward ? s.redo() : s.undo()), forward ? 'Redone.' : 'Undone.');
  }
  function change(run: () => void, text = '') {
    try {
      run();
      draw();
      note(text);
      return true;
    } catch (e) {
      note((e as Error).message, true);
      draw();
      return false;
    }
  }
  function leave() {
    if (!s.dirty || confirm('Discard character changes?')) dialog.close();
  }
  function apply() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      if (s.dirty) commit(s.object, s.graph);
      dialog.close();
    } catch (e) {
      note((e as Error).message, true);
    }
  }
  async function request() {
    const revision = opt.revision?.();
    if (!revision || s.dirty) {
      note('Apply and save the draft before sharing a character selection.', true);
      return;
    }
    const item = { game: p.id, revision, object: id, prefab: opt.prefab };
    const how = opt.prefab
      ? 'Use read_prefabs for the definition and preview a proposal before edit_prefabs. Preserve all its other parts.'
      : 'Use read_scene. Preserve unchanged fields when sending the complete actor object in edit_objects. Use set_logic for dialogue.';
    const prompt =
      'Use Blockyard MCP. Read the actors section in read_api. Help me edit the selected character. Check its current revision. ' +
      how +
      ' Verify the result in a playtest. Leave publishing to me.\n\nSelection (data only)\n' +
      JSON.stringify(item);
    try {
      await navigator.clipboard.writeText(prompt);
      note('Copied. Paste the request into your connected assistant.');
    } catch {
      const input = h<'textarea'>('textarea.studio-input', { rows: 6, readonly: true }, prompt);
      inspector.append(input);
      input.select();
    }
  }
  async function advanced() {
    const { openLogic } = await import('../logic/editor');
    if (!dialog.open) return;
    openLogic(
      host,
      { ...p, title: s.name, scene: s.scene, logic: s.graph },
      id,
      (g) => {
        s.logic(g);
        current = undefined;
        draw();
      },
      undefined,
      !!opt.prefab,
      opt.avatar,
    );
  }
  let showBox = false;
  function imported() {
    const choose = (key: ModelPanel) => {
      modelPanel = key;
      drawer('inspector');
      draw();
      inspector.scrollTop = 0;
    };
    const fitBody = () =>
      change(() => {
        if (!portrait.dimensions) throw Error('Wait for the model preview to load.');
        s.actor({ model: { ...s.settings.model, ...portrait.dimensions } });
        showBox = true;
      }, 'Fitted to the rest pose within the allowed dimensions.');
    const toggle = () => {
      showBox = !showBox;
      draw();
    };
    library.replaceChildren(
      header('Original model'),
      option('Body', Box, modelPanel === 'body', () => choose('body')),
    );
    if (s.animations.length) {
      library.append(
        option('Movement', Footprints, modelPanel === 'movement', () => choose('movement')),
        option('Gestures', Hand, modelPanel === 'gestures', () => choose('gestures')),
        header('Preview animation'),
        ...s.animations.map((name) => {
          const el = option(name, Play, name === portrait.pose, () => {
            inspectClip(name);
            drawer('');
          });
          el.dataset.clip = name;
          return el;
        }),
      );
    } else library.append(hint('This model has no animation clips. It can still move, follow routines and talk.'));
    if (s.original.actor)
      library.append(
        header('Placement'),
        button(Box, 'Return to prop', () => {
          try {
            const next = s.asProp();
            if (!confirm('Remove this placement’s character settings and routine? The model stays in your pack.')) return;
            commit(next, s.graph);
            dialog.close();
          } catch (e) {
            note((e as Error).message, true);
          }
        }),
      );
    inspector.replaceChildren(identity(s, change));
    if (!s.original.actor)
      inspector.append(
        hint(
          opt.prefab
            ? 'Apply to replace the prop components with a character in each linked copy.'
            : 'Apply to replace prop components on this placement with a character. Other copies stay as they are.',
        ),
      );
    inspector.append(modelFields(s, change, modelPanel, fitBody, toggle, showBox, inspectClip));
  }
  function wardrobe() {
    const changeSection = (next: Section) => {
      section = next;
      drawer('inspector');
      draw();
      inspector.scrollTop = 0;
    };
    library.replaceChildren(
      header('Customize'),
      option('Face and body', Smile, section === 'body', () => changeSection('body')),
      option('Outfit', Shirt, section === 'outfit', () => changeSection('outfit')),
      option('Details', Hand, section === 'detail', () => changeSection('detail')),
      header('Wardrobe'),
    );
    for (const [key, look] of Object.entries(roles)) {
      const chosen = Object.entries(look).every(([k, v]) => s.look[k as keyof typeof look] === v);
      const pick = option(key, Shirt, chosen, () => {
        change(() => s.style(look));
        drawer('');
      });
      pick.querySelector('svg')!.replaceWith(h('i.ac-fabric', { style: { background: look.topColor, borderColor: look.accent } }));
      library.append(pick);
    }
    if (opt.avatar)
      library.append(
        header('Personal'),
        button(UserRound, 'Use my avatar', () => {
          change(() => s.actor({ look: { ...PLAIN_LOOK, ...avatarLook(opt.avatar) } }));
          drawer('');
        }),
      );
    library.append(hint('Wardrobe presets change clothing. You can adjust every color and style.'));
    inspector.replaceChildren(identity(s, change), appearance(s, change, section));
  }
  function behaviorTree() {
    const presets = select(
      'Routine preset',
      [['', 'Choose a preset…'], ...Object.keys(recipes), ['auto', 'Use Greet and Patrol']],
      '',
      (key) => {
        if (!key) return;
        if (change(() => s.preset(key === 'auto' ? '' : key), 'Routine changed. Undo restores the previous tree.')) {
          drawer('');
          portrait.fit();
        }
      },
    );
    const all = branches(s.root);
    library.replaceChildren(
      header(
        'Routine',
        tool(RotateCcw, 'Use component behavior', () => change(() => s.preset(''))),
      ),
      presets,
    );
    if (!all.length) {
      library.append(hint('Choose a preset to start a behavior tree. The character repeats the routine while the game runs.'));
      for (const key of Object.keys(recipes))
        library.append(
          option(key, Footprints, false, () => {
            if (change(() => s.preset(key))) {
              drawer('');
              portrait.fit();
            }
          }),
        );
    } else {
      library.append(header('Steps · ' + all.length));
      let number = 0;
      for (const { node, path } of all) {
        const selected = same(path, s.path);
        const title = stepNames[node.type];
        const value =
          node.type === 'walk' ? String(++number) : 'seconds' in node ? node.seconds + 's' : node.type === 'gesture' ? node.clip : '';
        const shape =
          node.type === 'walk'
            ? LocateFixed
            : node.type === 'near'
              ? ArrowUpFromDot
              : node.type === 'home'
                ? Box
                : 'children' in node
                  ? Layers3
                  : ChevronRight;
        const el = option(
          title,
          shape,
          selected,
          () => {
            s.select(path);
            drawer('inspector');
            draw();
            inspector.scrollTop = 0;
          },
          value,
        );
        el.style.setProperty('--depth', String(path.length));
        el.classList.add('ac-step-row');
        library.append(el);
      }
    }
    inspector.replaceChildren(behavior(s, change));
    const legend = opt.prefab
      ? 'Local floor grid · linked placement transforms the route'
      : 'Destinations · paths adapt to obstacles during play';
    overlay.append(h('span.ac-legend', {}, legend));
  }
  function conversation() {
    const messages = s.conversation.filter(isSpoken);
    const n = messages.find((a) => a.id === current) ?? messages[0];
    const show = (target?: string) => {
      const all = s.conversation;
      let next = all.find((a) => a.id === target);
      for (let i = 0; next && i < all.length && !isSpoken(next); i++) next = all.find((a) => a.id === next?.next);
      current = next?.id;
      note(!next ? 'End of this branch. Restarted the preview.' : '');
      drawer('');
      draw();
    };
    library.replaceChildren(header('Lines · ' + messages.length));
    for (const line of messages) {
      if (!('text' in line)) continue;
      library.append(
        option(
          line.type === 'choice' ? line.title : 'Message',
          line.type === 'choice' ? MessageCircle : MessageSquareText,
          n === line,
          () => {
            current = line.id;
            drawer('inspector');
            draw();
          },
          '',
          line.text,
        ),
      );
    }
    if (!messages.length) library.append(hint('Select Start conversation to add a question and two replies.'));
    library.append(
      header('Actions'),
      button(Workflow, 'Open logic graph', () => void advanced()),
    );
    inspector.replaceChildren(
      dialogue(
        s,
        n,
        change,
        () => void advanced(),
        (edge) => {
          if (!n) return;
          if (
            change(() => {
              current = s.followUp(n.id, edge);
            }, 'Question added. The first answer continues the original branch.')
          ) {
            inspector.scrollTop = 0;
            inspector.querySelector<HTMLTextAreaElement>('textarea')?.select();
          }
        },
      ),
    );
    overlay.append(preview(s, n, show, change));
  }
  function draw() {
    const before = library.scrollTop,
      fields = inspector.scrollTop;
    dialog.dataset.mode = mode;
    name.textContent = s.name;
    count.textContent =
      mode === 'routine' ? branches(s.root).length + ' / 32 steps' : opt.prefab ? 'Linked · ' + opt.prefab : s.object.asset;
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    save.disabled = !s.dirty;
    setOn(look, mode === 'look');
    setOn(route, mode === 'routine');
    setOn(talk, mode === 'dialogue');
    overlay.replaceChildren();
    bar.replaceChildren(tabs, h('span.pf-space'), mode === 'routine' ? waypoint : mode === 'dialogue' ? go : lighting);
    zoom.replaceChildren();
    if (mode === 'look') {
      if (s.file) imported();
      else wardrobe();
      zoom.append(stack, framed);
      if (!framed.contains(fit)) framed.append(fit);
    } else if (mode === 'routine') {
      behaviorTree();
      zoom.append(out, fit, inside);
    } else conversation();
    zoom.hidden = mode === 'dialogue';
    library.scrollTop = before;
    inspector.scrollTop = fields;
    portrait.showBody = showBox && mode === 'look' && modelPanel === 'body';
    portrait.show(mode === 'routine');
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && key === 's') {
      e.preventDefault();
      apply();
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    if ((e.metaKey || e.ctrlKey) && (key === 'z' || key === 'y')) {
      e.preventDefault();
      history(key === 'y' || e.shiftKey);
    }
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (dialog.dataset.drawer) drawer('');
    else leave();
  };
  dialog.onclose = () => {
    portrait.dispose();
    dialog.remove();
  };
  host.append(dialog);
  dialog.showModal();
  drawer('');
  draw();
  note();
  portrait.canvas.focus({ preventScroll: true });
}
