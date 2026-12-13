import { Boxes, RotateCcw, X } from 'lucide';
import { Group } from 'three';
import type { AssetPack, PackModel } from '../../api/asset-pack';
import { finishes, type Finish } from '../../api/materials';
import { decodeGlb } from '../../api/pack-glb';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { Stage, parseModel } from '../stage';
import type { Design } from './design';
import type { Request, Response } from './copy-worker';
import { copyIdentity } from './voxel-copy';
import './copy-dialog.css';

/** Both views use the same camera angles and the Studio renderer. Do no
 * work while idle, and only sample the original GLB once per dialog. */
export function openVoxelCopy(host: HTMLElement, pack: AssetPack, file: PackModel, edit: (d: Design) => void) {
  const modal = h<'dialog'>('dialog.voxel-copy', { 'aria-label': 'Voxel copy' });
  const notice = h('div.vc-notice', { role: 'status' }, 'Reading the model…');
  const original = h<'canvas'>('canvas', { tabIndex: 0, 'aria-label': 'Original model. Drag or use arrow keys to rotate both previews.' });
  const result = h<'canvas'>('canvas', { tabIndex: 0, 'aria-label': 'Voxel copy. Drag or use arrow keys to rotate both previews.' });
  const left = h('small'),
    right = h('small');
  let worker: Worker | undefined, source: Stage | undefined, copy: Stage | undefined, design: Design | undefined;
  let ready = false,
    busy = false,
    queued = false;
  let pending = 0,
    timer = 0,
    frame = 0,
    yaw = -0.59,
    pitch = 0.34;
  const identity = copyIdentity(pack, file);
  const submit = h<'button'>(
    'button.studio-button.primary',
    {
      type: 'button',
      disabled: true,
      onclick: () => {
        if (!design) return;
        modal.close();
        edit(design);
      },
    },
    'Edit copy',
  );
  function status(message: string, error = false) {
    notice.textContent = message;
    notice.classList.toggle('error', error);
  }
  const fail = (e: unknown) => status(e instanceof Error ? e.message : 'Could not read the model.', true);
  function paint(canvas: HTMLCanvasElement, stage?: Stage) {
    if (!stage || !canvas.clientWidth || !canvas.clientHeight) return;
    const factor = Math.min(devicePixelRatio, 2, 896 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const width = Math.round(canvas.clientWidth * factor),
      height = Math.round(canvas.clientHeight * factor);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    stage.draw(canvas, yaw, pitch, 1.04, 'day', 0);
  }
  function draw() {
    if (frame || !modal.open) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!modal.open) return;
      try {
        paint(original, source);
        paint(result, copy);
      } catch (e) {
        fail(e);
      }
    });
  }
  function rotate(x: number, y: number) {
    yaw = x;
    pitch = Math.max(-1.5, Math.min(1.5, y));
    draw();
  }
  for (const canvas of [original, result]) {
    canvas.onpointerdown = (e) => {
      const startX = yaw,
        startY = pitch;
      canvas.setPointerCapture(e.pointerId);
      canvas.onpointermove = (m) => rotate(startX + (m.clientX - e.clientX) * 0.013, startY + (m.clientY - e.clientY) * 0.013);
      canvas.onlostpointercapture = () => {
        canvas.onpointermove = null;
      };
    };
    canvas.onkeydown = (e) => {
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
        dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
      if (dx || dy) {
        rotate(yaw + dx * 0.2, pitch + dy * 0.16);
        e.preventDefault();
      }
    };
  }
  // Skip intermediate settings if a slow device is still converting the
  // previous selection. Only the most recent result can enable Edit copy.
  function submitSettings() {
    if (!ready || busy || !queued || !modal.open) return;
    busy = true;
    queued = false;
    worker!.postMessage({
      id: pending,
      identity,
      settings: {
        resolution: +size.input.value,
        colors: +colors.input.value,
        finish: style.value ? (style.value as Finish) : undefined,
      },
    } satisfies Request);
  }
  async function receive({ data }: MessageEvent<Response>) {
    if (!modal.open) return;
    if ('triangles' in data) {
      left.textContent = data.triangles.toLocaleString() + ' triangles';
      try {
        const { scene } = await parseModel(decodeGlb(file.glb).buffer);
        source = new Stage(new Group().add(scene));
        if (!modal.open) {
          source.dispose();
          return;
        }
        draw();
        ready = true;
        change();
      } catch (e) {
        fail(e);
      }
      return;
    }
    const { id } = data;
    busy = false;
    submitSettings();
    if (id && id !== pending) return;
    try {
      if ('error' in data) throw Error(data.error);
      const out = data.copy;
      const { scene } = await parseModel(data.bytes);
      const next = new Stage(new Group().add(scene));
      if (!modal.open || id !== pending) {
        next.dispose();
        return;
      }
      copy?.dispose();
      copy = next;
      design = out.design;
      right.textContent = out.dimensions.join(' × ') + ' · ' + out.boxes + ' boxes · ' + out.colors + ' colours';
      status(out.warnings.join(' ') || 'The original and its placements stay unchanged.');
      submit.disabled = false;
      draw();
    } catch (e) {
      if (modal.open && (!id || id === pending)) {
        copy?.dispose();
        copy = undefined;
        result.width = result.width;
        fail(e);
        right.textContent = 'No copy';
      }
    }
  }
  function change() {
    pending++;
    queued = false;
    submit.disabled = true;
    design = undefined;
    window.clearTimeout(timer);
    if (ready) {
      status('Building the copy…');
      timer = window.setTimeout(() => {
        queued = true;
        submitSettings();
      }, 100);
    }
  }
  function slider(label: string, min: number, value: number) {
    const input = h<'input'>('input', { type: 'range', min, max: 32, value, 'aria-label': label });
    const score = h('span', {}, String(value));
    input.oninput = () => {
      score.textContent = input.value;
      change();
    };
    return { input, row: h('label', {}, h('span', {}, label, score), input) };
  }
  const size = slider('Cell limit', 6, 24),
    colors = slider('Colour limit', 1, 16);
  const style = h<'select'>(
    'select.studio-input',
    { 'aria-label': 'Colour source' },
    h('option', { value: '' }, 'Original colours'),
    ...Object.keys(finishes).map((f) => h('option', { value: f }, f + ' palette')),
  );
  style.onchange = change;
  modal.append(
    h(
      'div.vc-top',
      {},
      icon(Boxes, 17),
      h('h2', {}, 'Voxel copy'),
      h('span', {}, file.name),
      tool(RotateCcw, 'Reset both views', () => rotate(-0.59, 0.34)),
      tool(X, 'Close voxel copy', () => modal.close()),
    ),
    h(
      'div.vc-views',
      {},
      h('section', {}, h('strong', {}, 'Original GLB'), original, left),
      h('section', {}, h('strong', {}, 'Editable copy'), result, right),
    ),
    h('div.vc-fields', {}, size.row, colors.row, h('label', {}, h('span', {}, 'Colour source'), style)),
    h('div.vc-bottom', {}, notice, h('button.studio-button', { type: 'button', onclick: () => modal.close() }, 'Cancel'), submit),
  );
  const resize = new ResizeObserver(draw);
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.onclose = () => {
    pending++;
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    resize.disconnect();
    worker?.terminate();
    source?.dispose();
    copy?.dispose();
    modal.remove();
  };
  host.append(modal);
  modal.showModal();
  resize.observe(result);
  try {
    worker = new Worker(new URL('./copy-worker.ts', import.meta.url), { type: 'module', name: 'Voxel copy' });
    worker.onmessage = receive;
    worker.onerror = () => {
      ready = false;
      submit.disabled = true;
      fail('Could not load the model converter. Close this window and try again.');
    };
    worker.postMessage({ glb: file.glb } satisfies Request);
  } catch (e) {
    fail(e);
  }
}
