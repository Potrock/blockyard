/** Half-open changed ranges in the original and revised sequences. The untouched lines
 * between ranges are identical. Bound the longest-common-subsequence table even on rewrites. */
export type LineEdit = { from: number; to: number; start: number; end: number };

export function lineDiff(a: string[], b: string[]): LineEdit[] {
  let head = 0, stop = a.length, finish = b.length;
  while (head < stop && head < finish && a[head] === b[head]) head++;
  if (head === stop && head === finish) return [];
  while (stop > head && finish > head && a[stop - 1] === b[finish - 1]) { stop--; finish--; }
  const n = stop - head, m = finish - head, width = m + 1;
  if (!n || !m || (n + 1) * width > 500000) return [{ from: head, to: stop, start: head, end: finish }];
  const lengths = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const k = i * width + j;
      lengths[k] = a[i + head] === b[j + head] ? 1 + lengths[k + width + 1] : Math.max(lengths[k + width], lengths[k + 1]);
    }
  }
  const edits: LineEdit[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[head + i] === b[head + j]) { i++; j++; continue; }
    const from = head + i, start = head + j;
    do {
      const k = i * width + j;
      if (j === m || (i < n && lengths[k + width] >= lengths[k + 1])) i++;
      else j++;
    } while ((i < n || j < m) && (i === n || j === m || a[head + i] !== b[head + j]));
    edits.push({ from, to: head + i, start, end: head + j });
  }
  return edits;
}
