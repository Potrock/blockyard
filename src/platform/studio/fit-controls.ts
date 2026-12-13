import { h } from '../ui/dom';
import './hand-fit.css';

export function tabs<T extends string>(items: Record<T, string>, current: T, change: (next: T) => void) {
  const root = h('div.fit-tabs');
  for (const key of Object.keys(items) as T[]) {
    const tab = h('button', { type: 'button', 'aria-pressed': String(key === current) }, items[key]);
    tab.onclick = () => {
      for (const item of root.children) item.setAttribute('aria-pressed', String(item === tab));
      change(key);
    };
    root.append(tab);
  }
  return root;
}

/** Numeric input for precise values, with a draggable label for visual adjustments. */
export function number(label: string, axis: string, value: number, low: number, high: number, step: number, edit: (n: number) => void) {
  const input = h<'input'>('input.studio-input', {
    type: 'number',
    value,
    min: low,
    max: high,
    step: 'any',
    'aria-label': label,
    inputMode: 'decimal',
  });
  const drag = h('span', { title: 'Drag to adjust ' + label }, axis);
  const set = (n: number) => {
    value = Math.round(Math.min(high, Math.max(low, n)) * 10000) / 10000;
    input.valueAsNumber = value;
    edit(value);
  };
  input.oninput = () => {
    if (input.validity.valid && Number.isFinite(input.valueAsNumber)) edit((value = input.valueAsNumber));
  };
  input.onblur = () => {
    input.valueAsNumber = value;
  };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      set(value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1));
    }
  };
  drag.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = value,
      x = e.clientX;
    drag.setPointerCapture(e.pointerId);
    drag.onpointermove = (move) => set(start + Math.round((move.clientX - x) / 3) * step);
    drag.onlostpointercapture = () => {
      drag.onpointermove = null;
    };
  };
  return Object.assign(h('label.fit-number', {}, drag, input), {
    sync(n: number) {
      input.valueAsNumber = value = n;
    },
  });
}
