import { Copy, Download, Ruler, RotateCcw, X } from 'lucide';
import type { AssetPack } from '../../api/asset-pack';
import type { CharacterLook } from '../../character/look';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import type { SizeReply } from './size-worker';
import { sizeSource, type SizeJob, type SizeView } from './size-source';
import './size-dialog.css';

const concise = (n: number) => (n > 0 && n < 0.01 ? '<0.01' : String(+n.toFixed(2)));

/** Read-only trial, including for an uninstalled or unsaved pack. */
export function compareSize(host: HTMLElement, pack: AssetPack, id: string, look: CharacterLook, initial: SizeView) {
  const source = sizeSource(pack, id);
  const modal = h<'dialog'>('dialog.size-dialog', { 'aria-label': 'Compare size' });
  const status = h('div.size-status', { role: 'status' }, 'Preparing the comparison…');
  const canvas = h<'canvas'>('canvas', { width: 864, height: 512, 'aria-label': source.name + ' beside your avatar' });
  const metrics = h('div.size-metrics');
  const grid = h('span.size-grid');
  const field = { min: 0.25, max: 3, step: 0.01, value: '1' };
  const slider = h<'input'>('input', { type: 'range', ...field, 'aria-label': 'Preview scale' });
  const number = h<'input'>('input.studio-input', { type: 'number', ...field, 'aria-label': 'Scene scale', inputmode: 'decimal' });
  const reset = tool(RotateCcw, 'Reset scale', () => changeScale(1));
  let view = initial,
    scale = 1,
    worker: Worker | undefined;
  let busy = false,
    queued = false,
    report = '';
  const copy = tool(
    Copy,
    'Copy measurements',
    async () => {
      try {
        await navigator.clipboard.writeText(report);
        status.textContent = 'Copied the asset key, scale and measurements.';
      } catch {
        status.textContent = 'Clipboard unavailable. Use the measurements shown here.';
      }
    },
    'Copy measurements',
  );
  const save = tool(
    Download,
    'Save comparison',
    () =>
      canvas.toBlob((blob) => {
        if (!blob) return;
        const href = URL.createObjectURL(blob);
        h<'a'>('a', { href, download: pack.id + '-' + id + '-size.png' }).click();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      }),
    'Save PNG',
  );
  const angles = ['iso', 'front', 'side', 'back'] as const;
  const views = angles.map((v) => {
    const label = v === 'iso' ? '3D' : v[0].toUpperCase() + v.slice(1);
    return h<'button'>(
      'button',
      {
        type: 'button',
        onclick: () => {
          if (view === v) return;
          view = v;
          refresh();
        },
      },
      label,
    );
  });
  function changeScale(n: number) {
    if (!Number.isFinite(n)) n = scale;
    const next = Math.min(3, Math.max(0.25, Math.round(n * 100) / 100));
    number.value = slider.value = String(next);
    if (scale === next) return;
    scale = next;
    refresh();
  }
  slider.oninput = () => changeScale(slider.valueAsNumber);
  number.onchange = () => changeScale(number.valueAsNumber);
  number.onkeydown = (e) => {
    if (e.key === 'Enter') changeScale(number.valueAsNumber);
  };
  function fail(message: string) {
    modal.removeAttribute('aria-busy');
    status.textContent = message;
    status.classList.add('problem');
    metrics.replaceChildren();
    grid.textContent = '';
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }
  // Decode the mesh just once. During a drag keep at most one outstanding
  // image and one current set of controls, even on a slow tablet.
  function refresh(first = false) {
    if (!worker || !modal.open) return;
    views.forEach((b, i) => b.setAttribute('aria-pressed', String(angles[i] === view)));
    reset.disabled = scale === 1;
    copy.disabled = save.disabled = true;
    modal.setAttribute('aria-busy', 'true');
    if (busy) {
      queued = true;
      return;
    }
    busy = true;
    worker.postMessage(first ? ({ kind: 'size', source, look, view, scale } satisfies SizeJob) : { view, scale });
  }
  const stat = (label: string, value: string) => h('div', {}, h('span', {}, label), h('strong', {}, value));
  function receive({ data }: MessageEvent<SizeReply>) {
    if (!modal.open) return;
    busy = false;
    if (queued) {
      queued = false;
      refresh();
      return;
    }
    if ('error' in data) return fail(data.error);
    const { frame, ...summary } = data;
    if (!frame) return fail('The preview image was unavailable.');
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(new ImageData(frame.rgba, frame.width, frame.height), 0, 0);
    report = JSON.stringify(summary, null, 2);
    metrics.replaceChildren(
      stat('Width × height × depth', data.metres.map(concise).join(' × ') + ' m'),
      stat('Avatar height', concise(data.avatarHeight) + ' m'),
      stat('Relative height', concise(data.heightRatio) + '×'),
    );
    grid.textContent = 'Grid ' + concise(data.gridMetres!) + ' m';
    status.classList.remove('problem');
    status.textContent = data.warnings.join(' ') || 'Preview only. Your project and source files stay unchanged.';
    modal.removeAttribute('aria-busy');
    copy.disabled = save.disabled = false;
  }
  modal.append(
    h(
      'div.size-top',
      {},
      icon(Ruler, 17),
      h('h2', {}, 'Compare size'),
      h('span', {}, source.name),
      tool(X, 'Close comparison', () => modal.close()),
    ),
    h('div.size-stage', {}, canvas, h('div.pack-switch', { role: 'group', 'aria-label': 'Comparison angle' }, ...views), grid),
    metrics,
    h('div.size-scale', {}, h('span', {}, 'Scene scale'), slider, number, reset),
    h('div.size-footer', {}, status, copy, save),
  );
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.onclose = () => {
    worker?.terminate();
    modal.remove();
  };
  host.append(modal);
  modal.showModal();
  try {
    worker = new Worker(new URL('./size-worker.ts', import.meta.url), { type: 'module', name: 'Compare size' });
    worker.onmessage = receive;
    worker.onerror = () => fail('Could not start the size viewer. Close and reopen the comparison.');
    refresh(true);
  } catch (e) {
    fail(e instanceof Error ? e.message : 'Could not start the size viewer.');
  }
}
