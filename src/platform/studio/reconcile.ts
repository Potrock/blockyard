import { lineDiff, type LineEdit } from './line-diff';

export type Choice = 'mine' | 'incoming';
export type Conflict = { line: number; base: string[]; mine: string[]; incoming: string[] };
export type Reconciliation = { conflicts: Conflict[]; text(choices?: Choice[]): string };
type Change = LineEdit & { side: Choice };

const split = (s: string) => s.split('\n', 40001);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);

/** Merge only independent lines. Two different insertions at the same place need a choice.
 * Large rewrites stay intact so the editor never drops the unseen portion of a change. */
export function reconcile(saved: string, mine: string, incoming: string): Reconciliation {
  if (mine === saved || mine === incoming) return { conflicts: [], text: () => incoming };
  if (incoming === saved) return { conflicts: [], text: () => mine };
  const base = split(saved);
  const sides = { mine: split(mine), incoming: split(incoming) };
  if (Math.max(base.length, sides.mine.length, sides.incoming.length) > 40000) {
    return { conflicts: [{ line: 1, base: [saved], mine: [mine], incoming: [incoming] }],
      text: (choices) => choices?.[0] === 'incoming' ? incoming : mine };
  }
  // A conflict on one setting must not drag the independent setting on the next line into it.
  const edits = (['mine', 'incoming'] as const).flatMap((side) =>
    lineDiff(base, sides[side]).flatMap((e) => {
      const length = e.to - e.from;
      if (length < 2 || length > 150 || length !== e.end - e.start) return [{ ...e, side }];
      return Array.from({ length }, (_, i) =>
        ({ from: e.from + i, to: e.from + i + 1, start: e.start + i, end: e.start + i + 1, side }));
    })).sort((a, b) => a.from - b.from || a.to - b.to);
  const parts: (string[] | number)[] = [], conflicts: Conflict[] = [];
  const apply = (group: Change[], start: number, end: number, side: Choice) => {
    const lines: string[] = [];
    let at = start;
    for (const e of group) if (e.side === side) {
      lines.push(...base.slice(at, e.from), ...sides[side].slice(e.start, e.end));
      at = e.to;
    }
    lines.push(...base.slice(at, end));
    return lines;
  };
  let at = 0;
  for (let i = 0; i < edits.length;) {
    const first = edits[i++];
    const from = first.from;
    let to = first.to;
    const group = [first];
    while (i < edits.length && (edits[i].from < to || (from === to && edits[i].from === from && edits[i].to === from))) {
      const next = edits[i++];
      group.push(next);
      to = Math.max(to, next.to);
    }
    parts.push(base.slice(at, from));
    if (group.length === 1) parts.push(sides[first.side].slice(first.start, first.end));
    else {
      const left = apply(group, from, to, 'mine'), right = apply(group, from, to, 'incoming');
      if (same(left, right)) parts.push(left);
      else {
        parts.push(conflicts.length);
        conflicts.push({ line: from + 1, base: base.slice(from, to), mine: left, incoming: right });
      }
    }
    at = to;
  }
  parts.push(base.slice(at));
  return { conflicts, text: (choices) => parts.flatMap((part) =>
    typeof part === 'number' ? conflicts[part][choices?.[part] ?? 'mine'] : part).join('\n') };
}

/** Apply a remote update as individual CodeMirror edits to keep scroll, selection and local undo.
 * At EOF the separating newline belongs to the last change rather than the preceding line. */
export function textEdits(previous: string, next: string) {
  const a = split(previous), b = split(next);
  if (Math.max(a.length, b.length) > 40000) return [{ from: 0, to: previous.length, insert: next }];
  const offsets = (lines: string[]) => {
    const starts = [0];
    for (const line of lines) starts.push(starts.at(-1)! + line.length + 1);
    return starts;
  };
  const left = offsets(a), right = offsets(b);
  return lineDiff(a, b).map((edit) => {
    const eof = edit.to === a.length;
    const before = eof && edit.from > 0 ? 1 : 0;
    let from = left[edit.from] - before, to = left[edit.to] - Number(eof);
    let start = right[edit.start] - before, end = right[edit.end] - Number(eof);
    while (from < to && start < end && previous[from] === next[start]) { from++; start++; }
    while (from < to && start < end && previous[to - 1] === next[end - 1]) { to--; end--; }
    return { from, to, insert: next.slice(start, end) };
  });
}
