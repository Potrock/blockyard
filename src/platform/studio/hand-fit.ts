import { Copy, Eraser, Hand, Lightbulb, Link2, Pause, Play, RotateCcw, Smartphone, UserRound, X, ZoomIn, ZoomOut } from 'lucide';
import { findModel, readAssetPack, readAssetPacks, type AssetPack } from '../api/asset-pack';
import { savedHandFit, type HandFit } from '../api/hand-prop';
import pocket from '../api/pocket.json';
import { finishes } from '../api/materials';
import { avatarLook, type Avatar } from '../avatar';
import { h } from '../ui/dom';
import { HandPreview, type HandPose, type PreviewProp } from '../ui/hand-preview';
import { readHands, type HandProp } from './hand-props';
import type { Project } from './project';
import { previewProp } from './prop-preview';
import { contactOffset, fitSpan } from './prop-fit';
import { PALM_SPAN } from '../character/prop';
import { icon, tool } from './source';
import { number, tabs } from './fit-controls';
import type { AvatarHands } from './avatar-hands';

type Side = HandProp['hand'];
type Loaded = Awaited<ReturnType<typeof previewProp>>;
type Entry = { value: HandProp; loaded?: Loaded; error?: string; pendingFit?: boolean };
const button = (text: string, onclick: () => void) => h<'button'>('button.studio-button', { type: 'button', onclick }, text);
const field = (name: string, input: HTMLElement) => h('label.studio-field', {}, h('span', {}, name), input);

/** Keep the draft untouched until Apply. A stale asynchronous GLB can never replace a newer choice. */
export function fitHands(
  studio: HTMLElement,
  p: Project,
  avatar: Avatar | undefined,
  apply: (packs: AssetPack[], hands: HandProp[]) => void | false,
  single = false,
  trial?: { asset: string; label: string; remember: (fit: HandFit | null) => void },
) {
  const title = trial ? 'Try in hand' : single ? 'Carry prop' : 'Hand props';
  const modal = h<'dialog'>('dialog.hand-fit', { 'aria-label': title });
  const canvas = h<'canvas'>('canvas', { width: 960, height: 540, 'aria-label': 'First person preview' });
  const message = h('div.fit-status', { role: 'status' });
  const controls = h('div.fit-fields');
  const advice = h('div.fit-advice', { role: 'status' });
  const preview = new HandPreview();
  const entries = new Map<Side, Entry>();
  const props: PreviewProp[] = [];
  const worn: { mesh: Loaded['avatar']; hand: Side; mount: HandProp['mount']; span?: number; turn?: Loaded['avatar']['quaternion'] }[] = [];
  let body: AvatarHands | undefined,
    turntable = false,
    closeUp = false,
    pitch = 0.15,
    yaw = -0.32;
  let keepContact = true;
  let packs = p.packs ?? [];
  let sample: AssetPack | undefined;
  const original = p.hands ?? [];
  const previous = trial && original.find((item) => item.asset === trial.asset);
  let side: Side = trial
    ? (previous?.hand ?? (original.length === 1 && original[0].hand === 'right' ? 'left' : 'right'))
    : (original[0]?.hand ?? 'right');
  // A two-hand trial may cover another fitted prop. Keep its original fit
  // recoverable until Apply. Inspecting another tab alone never swaps it.
  let preferred = side;
  function covered() {
    if (entries.size < 2 || (entries.get('left')?.value.mount !== 'both' && entries.get('right')?.value.mount !== 'both')) return;
    return entries.get(preferred === 'left' ? 'right' : 'left');
  }
  let pose: HandPose = 'idle';
  let look = avatarLook(avatar, p.uniform);
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0,
    time = 0,
    last = 0,
    dirty = true;

  function render(now: number) {
    if (!modal.open || !modal.isConnected) return;
    if (dirty || (playing && now - last >= 32)) {
      if (playing && last) time += Math.min(0.1, (now - last) / 1000);
      last = now;
      dirty = false;
      const rendered =
        turntable && body
          ? body.draw(canvas, look, pose, time, worn, yaw, pitch, closeUp ? (covered() ? preferred : side) : undefined)
          : preview.draw(canvas, look, pose, time, props);
      if (!rendered) message.textContent = 'Preview needs WebGL. You can still edit the settings.';
    }
    frame = playing ? requestAnimationFrame(render) : 0;
  }
  function redraw() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(render);
  }
  function update() {
    props.length = 0;
    worn.length = 0;
    let pending = false,
      error = '';
    const hidden = covered();
    advice.replaceChildren();
    for (const entry of entries.values()) {
      const { loaded, value, error: problem } = entry;
      if (entry === hidden) {
        loaded?.prop.anchor.removeFromParent();
        loaded?.avatar.removeFromParent();
        continue;
      }
      if (problem) error = problem;
      else if (!loaded) pending = true;
      else {
        const { turn, contact } = loaded.update(value);
        if (value.hand === side && contact?.hint) {
          advice.append(h('span', {}, contact.hint));
          const y = contact.offsetY;
          if (y !== undefined)
            advice.append(
              button('Adjust height', () => {
                value.offset[1] = y;
                update();
                inspect();
              }),
            );
        }
        props.push(loaded.prop);
        worn.push({ hand: value.hand, mount: value.mount, span: value.span, turn, mesh: loaded.avatar });
      }
    }
    save.disabled = pending || !!error || (single && props.length !== 1);
    copy.disabled = save.disabled;
    if (remember) remember.disabled = !entries.get(side)?.loaded;
    const replaces = trial && original.find((item) => item.hand === side && item !== previous);
    message.classList.toggle('error', !!error);
    message.textContent =
      error ||
      (hidden && !pending
        ? 'This hold uses both hands. Applying removes ' + hidden.value.asset + (replaces ? ' and ' + replaces.asset : '') + '.'
        : '') ||
      (pending
        ? 'Loading model…'
        : single && !props.length
          ? 'Choose the prop this player will carry.'
          : replaces
            ? 'Applying replaces ' + replaces.asset + ' in the ' + side + ' hand.'
            : turntable
              ? 'Drag or use the arrow keys to rotate. Home resets the view.'
              : trial && packFit
                ? 'This asset has a saved fit. Reset fit restores it.'
                : trial
                  ? 'Choose a hand to hold this prop.'
                  : sample && props.length
                    ? 'Apply to add the Pocket light pack to this project.'
                    : 'Drag an axis label or use the arrow keys to adjust.');
    redraw();
  }

  async function select(hand: Side, value?: HandProp, fit = false) {
    entries.get(hand)?.loaded?.dispose();
    entries.delete(hand);
    const entry: Entry | undefined = value && { value, pendingFit: fit };
    if (entry) entries.set(hand, entry);
    update();
    if (hand === side) inspect();
    if (!entry) return;
    try {
      const loaded = await previewProp(packs, entry.value.asset);
      if (!modal.open || entries.get(hand) !== entry) return loaded.dispose();
      entry.loaded = loaded;
      if (fit) loaded.suggest(entry.value, true);
      entry.pendingFit = false;
    } catch (e) {
      if (entries.get(hand) !== entry || !modal.open) return;
      entry.error = (e as Error).message;
    }
    update();
    if (hand === side) inspect();
  }
  function switchSide(next: Side) {
    if (next === side) return;
    const moving = entries.get(side);
    const item = moving?.value;
    // A library trial moves just the prop being tested. Restore any existing
    // prop it temporarily displaced when the creator changes hands.
    if ((single || trial) && item) {
      const restore = trial && original.find((v) => v.hand === side && v !== previous);
      void select(side, restore && structuredClone(restore));
      preferred = side = next;
      void select(side, { ...item, hand: side }, moving.pendingFit);
    } else {
      side = next;
      inspect();
      update();
    }
  }
  function choose(asset: string) {
    if (!asset) return void select(side);
    preferred = side;
    const saved = savedHandFit(packs, asset);
    const shared = entries.get(side)?.value.share ? { share: true } : {};
    if (saved) return void select(side, { asset, hand: side, ...saved, ...shared });
    const hand: HandProp = {
      asset,
      hand: side,
      mount: 'handle',
      scale: 1,
      offset: [0, 0, 0],
      rotation: [0, 0, 0],
      angle: [0, 0, 0],
      ...shared,
    };
    void select(side, hand, true);
  }
  function tryLamp() {
    if (!packs.some((pack) => pack.id === 'pocket')) {
      sample = readAssetPack(pocket);
      packs = [...packs, sample];
    }
    choose('pocket/beacon Harbor');
  }

  function inspect() {
    const entry = entries.get(side);
    const item = entry?.value;
    const [asset, finish] = (item?.asset ?? '').split(' ');
    const choices = h<'select'>(
      'select.studio-input',
      { 'aria-label': 'Hand asset' },
      h('option', { value: '', disabled: single }, single ? 'Choose a prop…' : 'Empty hand'),
    );
    for (const pack of packs) {
      const group = h('optgroup', { label: pack.name });
      for (const a of [...pack.assets, ...(pack.models ?? [])]) {
        const key = pack.id + '/' + a.id;
        const model = findModel(packs, key);
        const value = model ? key : key + ' ' + (asset === key ? finish : pack.finish);
        group.append(h('option', { value, selected: asset === key }, a.name + (model ? ' · GLB' : '')));
      }
      choices.append(group);
    }
    choices.onchange = () => choose(choices.value);
    choices.disabled = !!trial;
    controls.replaceChildren(field('Asset', choices));
    if (!item) {
      controls.append(
        h('p.studio-hint', {}, 'Choose a model from this project. Add your own GLBs or voxel recipes in Scene → Asset packs.'),
      );
      if (!single && !packs.some((pack) => pack.id === 'pocket')) {
        const test = button('Try the lantern', tryLamp);
        test.prepend(icon(Lightbulb, 15));
        controls.append(test);
      }
      return;
    }
    if (entry === covered()) {
      controls.append(
        h('p.studio-hint', {}, 'This prop is set aside while the other hold uses both hands.'),
        button('Use this prop instead', () => {
          preferred = side;
          update();
          inspect();
        }),
      );
      return;
    }
    if (!entry?.loaded) return;
    if (!single) {
      const shared = h<'input'>('input', { type: 'checkbox', checked: !!item.share });
      shared.onchange = () => {
        if (shared.checked) item.share = true;
        else delete item.share;
        update();
      };
      controls.append(h('label.fit-share', { title: 'Other players can see this on your avatar in this game.' }, shared, 'Show on avatar'));
    }
    const mount = h<'select'>(
      'select.studio-input',
      { 'aria-label': 'Mount' },
      ...(['handle', 'support', 'both', 'palm', 'wrist'] as const).map((m) =>
        h(
          'option',
          { value: m, selected: m === item.mount },
          { handle: 'Grip', support: 'Open palm', both: 'Both hands', palm: 'Hand accessory', wrist: 'Wrist' }[m],
        ),
      ),
    );
    mount.onchange = () => {
      preferred = side;
      item.mount = mount.value as HandProp['mount'];
      if (item.mount === 'support' || item.mount === 'both') item.angle = [0, 0, 0];
      entry.loaded!.suggest(item);
      update();
      inspect();
    };
    const pair = h('div.studio-twins', {}, field('Mount', mount));
    if (finish) {
      const paint = h<'select'>(
        'select.studio-input',
        { 'aria-label': 'Prop finish' },
        ...Object.keys(finishes).map((f) => h('option', { selected: f === finish }, f)),
      );
      paint.onchange = () => void select(side, { ...item, asset: asset + ' ' + paint.value });
      pair.append(field('Finish', paint));
    }
    controls.append(pair);
    const snapshot = () => ({ scale: item.scale, offset: [...item.offset] as HandProp['offset'], span: item.span ?? PALM_SPAN.normal });
    let origin = snapshot();
    const span =
      item.mount === 'both'
        ? number('Palm spacing in cm', 'Palms (cm)', +(origin.span * 100).toFixed(2), PALM_SPAN.min * 100, PALM_SPAN.max * 100, 1, (n) => {
            item.span = fitSpan(n / 100);
            origin = snapshot();
            update();
          })
        : undefined;
    const offsets: ReturnType<typeof number>[] = [];
    const controlsFor = (key: 'rotation' | 'offset' | 'angle', label: string, units: string) => {
      const offset = key === 'offset',
        max = offset ? 128 : 360;
      controls.append(
        h(
          'div.studio-field',
          {},
          h('div.fit-label', {}, label, h('span', {}, units)),
          h(
            'div.fit-vector',
            {},
            ...['X', 'Y', 'Z'].map((axis, i) => {
              const control = number(label + ' ' + axis, axis, item[key][i], -max, max, offset ? 0.05 : 1, (n) => {
                item[key][i] = n;
                if (offset) origin = snapshot();
                update();
              });
              if (offset) offsets.push(control);
              return control;
            }),
          ),
        ),
      );
    };
    const fit = button('Fit to hand', () => {
      entry.loaded!.suggest(item);
      update();
      inspect();
    });
    const contact = item.mount === 'support' || item.mount === 'handle' || item.mount === 'both';
    const link = tool(Link2, 'Keep contact while scaling', () => {
      keepContact = !keepContact;
      origin = snapshot();
      link.setAttribute('aria-pressed', String(keepContact));
    });
    link.setAttribute('aria-pressed', String(keepContact));
    controls.append(
      h(
        'div.fit-row',
        {},
        number('Scale', 'Scale', item.scale, 0.001, 100, 0.01, (n) => {
          if (contact && keepContact) {
            item.offset = contactOffset(origin, n);
            if (span) {
              item.span = fitSpan((origin.span * n) / origin.scale);
              span.sync(+(item.span * 100).toFixed(2));
            }
            offsets.forEach((field, i) => field.sync(item.offset[i]));
          }
          item.scale = n;
          update();
        }),
        contact ? link : null,
        fit,
      ),
    );
    if (span) controls.append(h('div.fit-row', {}, span));
    controlsFor('offset', 'Offset', 'texels');
    controls.append(advice);
    controlsFor('rotation', 'Model rotation', 'degrees');
    if (item.mount === 'handle' || item.mount === 'support') controlsFor('angle', 'Grip angle', 'degrees');
    const reset = button('Reset fit', () => choose(item.asset));
    reset.prepend(icon(RotateCcw, 13));
    const clear =
      trial && packFit
        ? tool(
            Eraser,
            'Clear saved pack fit',
            () => {
              trial.remember(null);
              modal.close();
            },
            'Clear pack fit',
          )
        : null;
    controls.append(h('div.fit-row', {}, reset, trial ? clear : single ? null : button('Remove', () => choose(''))));
  }

  const placements = () => [...entries.values()].filter((e) => e !== covered()).map((e) => e.value);
  const packFit = trial && savedHandFit(packs, trial.asset);
  const remember =
    trial &&
    button('Save fit to pack', () => {
      try {
        const { mount, scale, rotation, angle, offset, span } = entries.get(side)!.value;
        trial.remember({ mount, scale, rotation, angle, offset, ...(span === undefined ? {} : { span }) });
        modal.close();
      } catch (e) {
        message.classList.add('error');
        message.textContent = (e as Error).message;
      }
    });
  if (remember) remember.title = 'Save a reusable default in the open pack. The game and private library stay unchanged.';
  const copy = tool(Copy, 'Copy hand settings', async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ hands: readHands(placements(), packs) }, null, 2));
      message.classList.remove('error');
      message.textContent = 'Copied hand settings for MCP.';
    } catch (e) {
      message.classList.add('error');
      message.textContent = 'Could not copy settings. ' + (e as Error).message;
    }
  });
  const save = button(trial?.label ?? 'Apply', () => {
    try {
      const hands = placements();
      if (single && hands.length !== 1) throw Error('Choose one prop to carry.');
      const install = sample && hands.some((value) => value.asset.startsWith(sample!.id + '/'));
      const chosen = install ? readAssetPacks(packs) : (p.packs ?? []);
      if (apply(chosen, readHands(hands, chosen)) === false) return;
      modal.close();
    } catch (e) {
      message.classList.add('error');
      message.textContent = (e as Error).message;
    }
  });
  save.classList.add('primary');
  const playback = h('div');
  const play = () =>
    playback.replaceChildren(
      tool(playing ? Pause : Play, playing ? 'Pause preview' : 'Play preview', () => {
        playing = !playing;
        last = 0;
        play();
        redraw();
      }),
    );
  play();
  const portrait = tool(Smartphone, 'Portrait preview', () => {
    const tall = canvas.width > canvas.height;
    canvas.width = tall ? 540 : 960;
    canvas.height = tall ? 960 : 540;
    canvas.classList.toggle('portrait', tall);
    portrait.setAttribute('aria-pressed', String(tall));
    redraw();
  });
  portrait.setAttribute('aria-pressed', 'false');
  const zoom = tool(
    ZoomIn,
    'Hand detail',
    () => {
      closeUp = !closeUp;
      const label = closeUp ? 'Full body' : 'Hand detail';
      zoom.setAttribute('aria-label', label);
      zoom.title = label;
      zoom.replaceChildren(icon(closeUp ? ZoomOut : ZoomIn), label);
      redraw();
    },
    'Hand detail',
  );
  zoom.classList.add('fit-focus');
  const avatarView = tool(UserRound, 'Avatar preview', async () => {
    if (!body) {
      avatarView.disabled = true;
      try {
        const { AvatarHands } = await import('./avatar-hands');
        if (!modal.open) return;
        body = new AvatarHands();
      } catch {
        message.textContent = 'Could not load the avatar view. Try again.';
        return;
      } finally {
        avatarView.disabled = false;
      }
    }
    turntable = !turntable;
    canvas.classList.toggle('turntable', turntable);
    canvas.tabIndex = turntable ? 0 : -1;
    canvas.setAttribute('aria-label', turntable ? 'Rotate avatar with drag or arrow keys' : 'First person preview');
    avatarView.setAttribute('aria-pressed', String(turntable));
    update();
  });
  avatarView.setAttribute('aria-pressed', 'false');
  const limitPitch = (value: number) => Math.max(-1.15, Math.min(1.15, value));
  canvas.onpointerdown = (e) => {
    if (!turntable || e.button !== 0) return;
    const start = yaw,
      elevation = pitch,
      x = e.clientX,
      y = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (move) => {
      if (e.pointerId !== move.pointerId) return;
      yaw = start + ((move.clientX - x) * Math.PI * 2) / canvas.clientWidth;
      pitch = limitPitch(elevation + ((move.clientY - y) * Math.PI) / canvas.clientHeight);
      redraw();
    };
    canvas.onlostpointercapture = () => (canvas.onpointermove = null);
  };
  canvas.onkeydown = (e) => {
    if (!turntable) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') yaw += e.key === 'ArrowLeft' ? -Math.PI / 8 : Math.PI / 8;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') pitch = limitPitch(pitch + (e.key === 'ArrowUp' ? 0.2 : -0.2));
    else if (e.key === 'Home') {
      yaw = -0.32;
      pitch = 0.15;
    } else return;
    e.preventDefault();
    redraw();
  };
  const clothes = h<'select'>(
    'select.studio-input',
    { 'aria-label': 'Preview outfit' },
    h('option', { value: 'game' }, 'Game outfit'),
    h('option', { value: 'bare' }, 'Bare hands'),
    h('option', { value: 'padded' }, 'Padded gloves'),
    h('option', { value: 'fingerless' }, 'Fingerless gloves'),
  );
  clothes.onchange = () => {
    look = avatarLook(avatar, p.uniform);
    if (clothes.value !== 'game') look.gloves = clothes.value as typeof look.gloves;
    redraw();
  };
  modal.append(
    h(
      'header',
      {},
      icon(Hand, 17),
      h('h2', {}, title),
      avatarView,
      portrait,
      copy,
      tool(X, 'Close hand props', () => modal.close()),
    ),
    h(
      'div.fit-layout',
      {},
      h(
        'div.fit-view',
        {},
        h(
          'div.fit-toolbar',
          {},
          playback,
          tabs<HandPose>({ idle: 'Idle', run: 'Run', jump: 'Jump' }, pose, (value) => {
            pose = value;
            if (!playing) time = 0;
            redraw();
          }),
          clothes,
        ),
        h('div.fit-frame', {}, canvas, zoom),
      ),
      h('div.fit-panel', {}, tabs<Side>({ left: 'Left hand', right: 'Right hand' }, side, switchSide), controls),
    ),
    h(
      'footer',
      {},
      message,
      button('Cancel', () => modal.close()),
      remember ?? null,
      save,
    ),
  );
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.onclose = () => {
    cancelAnimationFrame(frame);
    preview.dispose();
    body?.dispose();
    for (const e of entries.values()) e.loaded?.dispose();
    entries.clear();
    modal.remove();
  };
  studio.append(modal);
  modal.showModal();
  inspect();
  update();
  for (const v of original) if (!trial || v.hand !== side || previous) void select(v.hand, structuredClone(v));
  if (trial && !previous) choose(trial.asset);
}
