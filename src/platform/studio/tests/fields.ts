import { h } from '../../ui/dom';

export function field(label: string, input: HTMLElement, title?: string) {
  return h('label.lab-field', { title }, h('span', {}, label), input);
}
export const option = (value: string | number, label: string) => h<'option'>('option', { value: String(value) }, label);

export function select(label: string, value: string | number, items: HTMLOptionElement[], change: (next: string) => void) {
  const el = h<'select'>('select.studio-input', { 'aria-label': label }, ...items);
  el.value = String(value);
  el.onchange = () => change(el.value);
  return el;
}
export function words(label: string, value: string | undefined, limit: number, placeholder: string, change: (next: string) => void) {
  const el = h<'input'>('input.studio-input', {
    type: 'text',
    'aria-label': label,
    maxLength: limit,
    placeholder,
    value: value ?? '',
    spellcheck: false,
  });
  el.oninput = () => change(el.value);
  return el;
}
interface Range {
  min?: number;
  max?: number;
  integer?: boolean;
  placeholder?: string;
}
export function numeric(label: string, value: number | undefined, range: Range, change: (next: number | undefined) => void) {
  const el = h<'input'>('input.studio-input', {
    type: 'number',
    'aria-label': label,
    min: range.min,
    max: range.max,
    step: range.integer ? 1 : 'any',
    value: value === undefined ? '' : String(value),
    placeholder: range.placeholder ?? '—',
  });
  el.oninput = () => change(el.value === '' ? undefined : el.valueAsNumber);
  return el;
}
export function integer(label: string, value: number, min: number, max: number, change: (next: number) => void) {
  const el = numeric(label, value, { min, max, integer: true }, (next) => change(next ?? 0));
  el.required = true;
  return el;
}
