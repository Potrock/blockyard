import { lineDiff } from '../studio/line-diff';
import type { DiffLine, VersionDiff } from '../studio/history-model';

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Bounded text comparison for the editor and MCP. Keep source as text, including markup. */
export function sourceDiff(path: string, before?: Uint8Array, after?: Uint8Array): NonNullable<VersionDiff['file']> {
  const lines: DiffLine[] = [];
  const base = { path, lines, truncated: false };
  if ((before?.length ?? 0) + (after?.length ?? 0) > 512 * 1024) return { ...base, unavailable: 'large' };
  let left: string, right: string;
  try {
    left = utf8.decode(before);
    right = utf8.decode(after);
  } catch { return { ...base, unavailable: 'binary' }; }
  if (left.includes('\0') || right.includes('\0')) return { ...base, unavailable: 'binary' };
  const split = (text: string) => text.length ? text.split(/\r\n?|\n/) : [];
  const a = split(left), b = split(right);
  const edits = lineDiff(a, b);
  if (!edits.length) return left === right ? base : { ...base, unavailable: 'line-endings' };
  let chars = 0;
  const emit = (i: number | null, j: number | null) => {
    const raw = i === null ? b[j!] : a[i];
    if (lines.length >= 300 || chars >= 32000) { base.truncated = true; return; }
    const text = raw.length > 1000 ? raw.slice(0, 999) + '…' : raw;
    if (raw !== text) base.truncated = true;
    chars += text.length;
    lines.push({ old: i === null ? null : i + 1, current: j === null ? null : j + 1, text });
  };
  let prev = 0, current = 0;
  for (const { from, to, start, end } of edits) {
    if (from - prev > 6 || !prev && !current) {
      if (prev || current) {
        for (let i = 0; i < 3; i++) emit(prev + i, current + i);
        if (lines.length < 300) lines.push({ old: null, current: null, text: `${from - prev - 6} unchanged lines` });
      }
      const context = Math.min(from - prev, 3);
      prev = from - context;
      current = start - context;
    }
    while (prev < from) emit(prev++, current++);
    const limit = to > from && end > start ? 145 : 290;
    for (let i = from; i < Math.min(to, from + limit); i++) emit(i, null);
    for (let i = start; i < Math.min(end, start + limit); i++) emit(null, i);
    if (Math.max(to - from, end - start) > limit || lines.length >= 300 || chars >= 32000) {
      base.truncated = true;
      break;
    }
    prev = to;
    current = end;
  }
  if (!base.truncated) {
    for (let i = 0; i < Math.min(3, a.length - prev); i++) emit(prev + i, current + i);
  }
  return base;
}
