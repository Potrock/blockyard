/** Scene changes own the achievement and its associated Locker item. Keep
 * any author-written title, controls and other metadata. Only replace a
 * single unmodified generated field. Ambiguous completion rules need an
 * explicit source edit before the settings and game can change together. */
export function sceneMeta(original: string, edited: string, next: string): string | undefined {
  if (edited === original) return next;
  if (next === original || edited === next) return edited;

  const before = original.split('\n');
  const after = next.split('\n');
  const lines = edited.split('\n');
  const endings = (s: string) => (s.endsWith('\r') ? '\r' : '');
  for (const field of [/^    finish: /, /^    badge: |^  cosmetics: \{ badge: /, /^  tagline: /, /^  controls: /]) {
    const managed = (line: string) => field.test(line);
    const previous = before.find(managed);
    const replacement = after.find(managed);
    if (!previous || !replacement) continue;
    const controls = previous.startsWith('  controls:');
    const pad = (source: string[]) => (controls ? source.find((line) => line.startsWith('  gamepad: ')) : undefined);
    const oldPad = pad(before),
      newPad = pad(after);
    if (previous === replacement && oldPad === newPad) continue;

    const i = lines.findIndex(managed);
    if (i >= 0 && !lines.some((line, j) => j !== i && managed(line))) {
      if (lines[i].trimEnd() === replacement && pad(lines)?.trimEnd() === newPad) continue;
      if (lines[i].trimEnd() === previous && pad(lines)?.trimEnd() === oldPad && (!oldPad || lines[i + 1]?.trimEnd() === oldPad)) {
        const eol = endings(lines[i]);
        lines.splice(i, oldPad ? 2 : 1, replacement + eol, ...(newPad ? [newPad + eol] : []));
        continue;
      }
    }
    // Custom control hints and taglines are independent of game progress.
    if (!controls && !previous.startsWith('  tagline:')) return;
  }
  return lines.join('\n');
}
export const rewardConflict =
  'The completion reward in meta.ts has custom edits. Edit the achievement and badge in source or restore their generated fields.';
