import { h } from '../../ui/dom';
export const sub = (name: string) => h('h3.tr-sub', {}, name);
export const hint = (text: string) => h('p.tr-hint', {}, text);
export const field = (label: string, el: HTMLElement) => h('label.tr-field', {}, h('span', {}, label), el);
export const value = (name: string, min: number, max: number, v: number, change: (n: number) => void) => {
  const el = h<'input'>('input.tr-input', { type: 'number', value: v, min, max, 'aria-label': name });
  el.onchange = () => {
    const n = el.valueAsNumber;
    if (!Number.isInteger(n) || n < min || n > max) {
      el.valueAsNumber = v;
      return;
    }
    v = n;
    change(n);
  };
  el.onkeydown = (e) => {
    if (e.key === 'Enter') el.blur();
  };
  return el;
};
export function slider(name: string, v: number, min: number, max: number, change: (v: number) => void, label = (n: number) => String(n)) {
  const input = h<'input'>('input', { type: 'range', min, max, value: v, 'aria-label': name });
  const readout = h('output', {}, label(v));
  input.oninput = () => {
    readout.textContent = label(input.valueAsNumber);
  };
  input.onchange = () => change(input.valueAsNumber);
  return h('label.tr-slider', {}, h('span', {}, name), readout, input);
}
export function toggle(name: string, on: boolean, change: (v: boolean) => void) {
  const i = h<'input'>('input', { type: 'checkbox', checked: on, 'aria-label': name });
  i.onchange = () => change(i.checked);
  return h('label.tr-toggle', {}, h('span', {}, name), i);
}
export function pick<T extends string>(name: string, choices: Record<T, string>, v: T, change: (v: T) => void) {
  const el = h<'select'>(
    'select.tr-input',
    { 'aria-label': name },
    ...(Object.keys(choices) as T[]).map((key) => h('option', { value: key }, choices[key])),
  );
  el.value = v;
  el.onchange = () => change(el.value as T);
  return field(name, el);
}
