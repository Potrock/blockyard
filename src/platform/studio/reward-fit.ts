import { Award, Pause, Play, RotateCcw, X } from 'lucide';
import type { AssetPack } from '../api/asset-pack';
import { finishes } from '../api/materials';
import type { CosmeticDef } from '../api/types';
import { avatarLook, type Avatar } from '../avatar';
import { STYLES, type CharacterBuild } from '../character/look';
import { characterView } from '../ui/characterview';
import { h } from '../ui/dom';
import { number, tabs } from './fit-controls';
import { rewardFor, type Project } from './project';
import { defaultSize, presets, readReward, type Reward, type Wearable } from './reward';
import { icon, tool } from './source';
import './reward-fit.css';

export { defaultSize };

const button = (text: string, onclick: () => void) => h<'button'>('button.studio-button', { type: 'button', onclick }, text);
const field = (name: string, input: HTMLElement) => h('label.studio-field', {}, h('span', {}, name), input);
const label = (s: string) => s[0].toUpperCase() + s.slice(1);
const presetNames = { title: 'Player title', crown: 'Crown', pack: 'Backpack' };
const option = (key: string, text: string) => h('option', { value: key }, text);
function options(name: string, values: string[], selected: string) {
  const select = h<'select'>('select.studio-input', { 'aria-label': name }, ...values.map((s) => option(s, label(s))));
  select.value = selected;
  return select;
}
function group(pack: AssetPack) {
  return h(
    'optgroup',
    { label: pack.name },
    ...pack.assets.map((a) => option(pack.id + '/' + a.id + ' ' + pack.finish, a.name)),
    ...(pack.models ?? []).map((m) => option(pack.id + '/' + m.id, m.name)),
  );
}

/** A shared fitting room for a local project and a Live revision. The
 * selection and all the fit sliders are private until Apply succeeds. */
export function fitReward(studio: HTMLElement, p: Project, avatar: Avatar | undefined, apply: (value: Reward) => void | false, applyLabel='Apply') {
  const modal = h<'dialog'>('dialog.hand-fit.reward-fit', { 'aria-label': 'Locker reward' });
  const canvas = h<'canvas'>('canvas', { tabIndex: 0, 'aria-label': 'Rotate avatar with drag or left and right arrows' });
  const status = h('div.fit-status', { role: 'status' });
  const controls = h('div.fit-fields');
  const tag = h('strong');
  const stats = h('span');
  let distant = false;
  const range = h<'button'>(
    'button.reward-range',
    {
      type: 'button',
      title: 'Preview the simpler model used for distant players',
      'aria-pressed': 'false',
      onclick: () => {
        distant = !distant;
        range.setAttribute('aria-pressed', String(distant));
        dirty = true;
      },
    },
    'Distant',
  );
  const badge = h('div.reward-name', {}, icon(Award, 16), tag);
  const packs = p.packs ?? [];
  const outfit = avatarLook(avatar, p.uniform);
  let build = outfit.build ?? 'broad';
  let value: Reward = structuredClone(p.reward);
  let reward: CosmeticDef | undefined;
  let yaw = 0.37,
    playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
    zoom = false;
  let time = 0,
    frame = 0,
    last = 0,
    dirty = true;
  const style = options('Preview body', STYLES.build, build);
  style.onchange = () => {
    build = style.value as CharacterBuild;
    dirty = true;
  };
  const motion = options('Try gesture', ['idle', 'wave', 'victory', 'collect'], 'idle');
  motion.onchange = () => {
    time = playing ? 0 : 0.55;
    dirty = true;
  };
  const use = button(applyLabel, () => {
    try {
      if (apply(readReward(value, packs)) === false) return;
      modal.close();
    } catch (e) {
      fail(e);
    }
  });
  use.classList.add('primary');
  const list = h<'select'>(
    'select.studio-input',
    { 'aria-label': 'Reward model' },
    h('optgroup', { label: 'Presets' }, ...presets.map((k) => option(k, presetNames[k]))),
    ...packs.map(group),
  );
  const setChoice = () => {
    const key = typeof value === 'string' ? value : value.asset;
    const item = Array.from(list.options).find((o) => o.value.split(' ')[0] === key.split(' ')[0]);
    if (item) item.selected = true;
  };
  const resetView = () => {
    const back = typeof value === 'string' ? value === 'pack' : value.slot === 'back';
    yaw = back ? Math.PI - 0.39 : 0.37;
    dirty = true;
  };
  list.onchange = () => {
    const input = list.value;
    const slot = typeof value === 'object' ? value.slot : value === 'crown' ? 'hat' : 'back';
    value = presets.find((k) => k === input) ?? { slot, asset: input, turn: 0, size: defaultSize(slot), offset: [0, 0, 0] };
    resetView();
    fields();
  };

  function fail(e: unknown) {
    status.textContent = (e as Error).message;
    status.classList.add('error');
    use.disabled = true;
  }
  function update() {
    dirty = true;
    try {
      const selection = readReward(value, packs);
      reward = rewardFor({ ...p, reward: selection });
      status.classList.remove('error');
      status.textContent = reward.how || 'Finish a round';
      tag.textContent = reward.name;
      range.hidden = !reward.model;
      stats.textContent = reward.slot === 'title' ? 'Title' : '';
      badge.hidden = false;
      use.disabled = false;
    } catch (e) {
      reward = undefined;
      range.hidden = true;
      stats.textContent = '';
      badge.hidden = true;
      fail(e);
    }
  }
  function fields() {
    controls.replaceChildren();
    if (typeof value === 'object') {
      const v = value;
      const name = h<'input'>('input.studio-input', {
        'aria-label': 'Reward name',
        maxLength: 42,
        placeholder: list.selectedOptions[0]?.label,
        value: v.name ?? '',
      });
      name.oninput = () => {
        if (name.value.trim()) v.name = name.value;
        else delete v.name;
        update();
      };
      const mount = tabs<Wearable['slot']>({ back: 'Back', hat: 'Hat' }, v.slot, (next) => {
        if (v.size === defaultSize(v.slot)) v.size = defaultSize(next);
        v.slot = next;
        if (next === 'back') delete v.hair;
        resetView();
        fields();
      });
      controls.append(field('Locker name', name), mount);
      if (v.slot === 'hat') {
        const hair = options('Hair under hat', ['tuck', 'keep'], v.hair ?? 'tuck');
        hair.onchange = () => {
          v.hair = hair.value === 'keep' ? 'keep' : 'tuck';
          update();
        };
        controls.append(field('Hair under hat', hair));
      }
      const [key, finish] = v.asset.split(' ');
      if (finish) {
        const palette = options('Finish', Object.keys(finishes), finish);
        palette.onchange = () => {
          v.asset = key + ' ' + palette.value;
          update();
        };
        controls.append(field('Finish', palette));
      }
      const turns = [0, 90, 180, 270] as const;
      const rotation = options(
        'Facing',
        turns.map((n) => n + '°'),
        v.turn + '°',
      );
      rotation.onchange = () => {
        v.turn = turns[rotation.selectedIndex];
        update();
      };
      const size = number('Reward size', 'Size', v.size, 1, 12, 0.25, (n) => {
        v.size = n;
        update();
      });
      const reset = tool(RotateCcw, 'Reset fit', () => {
        v.offset = [0, 0, 0];
        v.turn = 0;
        v.size = defaultSize(v.slot);
        resetView();
        fields();
      });
      const offsets = ['X', 'Y', 'Z'].map((axis, i) =>
        number('Move ' + axis, axis, v.offset[i], -6, 6, 0.25, (n) => {
          v.offset[i] = n;
          update();
        }),
      );
      controls.append(
        h('div.fit-row.reward-size', {}, size, rotation, reset),
        h('div', {}, h('div.fit-label', {}, 'Position', h('span', {}, 'texels')), h('div.fit-vector', {}, ...offsets)),
        h(
          'p.studio-hint',
          {},
          'Drag an axis letter to adjust the fit. The Locker uses a still copy of the model. Edit the original in Asset packs.',
        ),
      );
    } else {
      controls.append(
        h(
          'p.studio-hint',
          {},
          packs.length
            ? 'Select a model from an installed pack to fit a custom hat or back item.'
            : 'Install a voxel recipe or Model Studio design in Scene → Asset packs to fit your own reward.',
        ),
      );
    }
    update();
  }

  const draw = (now: number) => {
    if (!modal.open || !modal.isConnected) return;
    frame = requestAnimationFrame(draw);
    if (document.hidden || (!dirty && (!playing || now - last < 40))) return;
    if (playing) time += Math.min(0.12, (now - last) / 1000);
    last = now;
    dirty = false;
    const scale = Math.min(devicePixelRatio, 2, 1024 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const width = Math.round(canvas.clientWidth * scale),
      height = Math.round(canvas.clientHeight * scale);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const view = characterView().draw(canvas, { ...outfit, build }, reward ? [reward] : [], {
      yaw,
      time,
      inspect: true,
      distant: distant && !!reward?.model,
      pose: motion.value,
      focus: zoom ? 'reward' : 'body',
    });
    if (view && reward?.model) {
      const label = reward.model.boxes.length + ' boxes · ' + view.itemTriangles + ' tris';
      if (stats.textContent !== label) stats.textContent = label;
    }
  };
  const playback = h('div');
  function play() {
    playback.replaceChildren(
      tool(playing ? Pause : Play, playing ? 'Pause preview' : 'Play preview', () => {
        playing = !playing;
        play();
        dirty = true;
      }),
    );
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const angle = yaw,
      x = e.clientX;
    canvas.onpointermove = (move) => {
      yaw = angle + (move.clientX - x) * 0.014;
      dirty = true;
    };
    canvas.onlostpointercapture = () => {
      canvas.onpointermove = null;
    };
  };
  canvas.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      yaw += e.key === 'ArrowRight' ? 0.18 : -0.18;
      dirty = true;
    }
  };
  const toolbar = h(
    'div.fit-toolbar',
    {},
    playback,
    tabs<'body' | 'detail'>({ body: 'Avatar', detail: 'Detail' }, 'body', (key) => {
      zoom = key === 'detail';
      dirty = true;
    }),
    tool(RotateCcw, 'Recenter avatar', resetView),
    style,
    motion,
  );
  modal.append(
    h(
      'header',
      {},
      icon(Award, 17),
      h('h2', {}, 'Locker reward'),
      tool(X, 'Close reward editor', () => modal.close()),
    ),
    h(
      'div.fit-layout',
      {},
      h('div.fit-view', {}, toolbar, h('div.reward-turntable', {}, canvas, badge, range, stats)),
      h('div.fit-panel', {}, field('Reward model', list), controls),
    ),
    h(
      'footer',
      {},
      status,
      button('Cancel', () => modal.close()),
      use,
    ),
  );
  const resize = new ResizeObserver(() => {
    dirty = true;
  });
  resize.observe(canvas);
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.onclose = () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    modal.remove();
  };
  setChoice();
  resetView();
  play();
  fields();
  studio.append(modal);
  modal.showModal();
  frame = requestAnimationFrame(draw);
}
