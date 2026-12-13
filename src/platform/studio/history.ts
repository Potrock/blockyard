import { ArrowRight, ChevronDown, FileDiff, History, RotateCcw, WrapText, X } from 'lucide';
import { h } from '../ui/dom';
import { icon, tool } from './source';
import type { FileChange, SavedVersion, VersionDiff, VersionList } from './history-model';

const short = (rev: string) => rev.slice(0, 7);
const size = (n: number | null) => n === null ? 'absent' : n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
const describe = (file: FileChange) => file.before === null ? 'Added' : file.after === null ? 'Removed' : 'Modified';
const time = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const actions: Record<SavedVersion['action'], string> = {
  create: 'Created draft', edit: 'Saved changes', restore: 'Recovered version',
  checkpoint: 'Recovered checkpoint', import: 'Imported game', existing: 'Earlier draft',
};
const label = (entry: SavedVersion) => entry.action === 'edit' && entry.changed ? (entry.changed === 1 ?
  entry.examples[0] : `${entry.changed} changed files`) : actions[entry.action];

/** Give the eye a smaller target than an entire line for a one-line replacement. */
function sourceLine(text: string, other?: string) {
  if (!text || !other) return h('code', {}, text);
  let start = 0, end = 0;
  const length = Math.min(text.length, other.length);
  while (start < length && text[start] === other[start]) start++;
  while (end < length - start && text[text.length - end - 1] === other[other.length - end - 1]) end++;
  if (start + end < 3 || start + end === text.length) return h('code', {}, text);
  return h('code', {}, text.slice(0, start), h('mark', {}, text.slice(start, text.length - end)), text.slice(text.length - end));
}

export function renderDiff(
  diff: HTMLElement,
  file: NonNullable<VersionDiff['file']>,
  truncated = 'Showing a limited comparison. Use read_file with the saved version to read the full file.',
) {
  const note = (msg: string) => h('p.history-empty', { role: 'status' }, msg);
  const messages = {
    binary: 'Binary asset. Compare sizes above.',
    large: 'This file is too large for an inline comparison.',
    'line-endings': 'Only the line endings changed.',
  };
  if (file.unavailable) return diff.replaceChildren(note(messages[file.unavailable]));
  const rows = h('div.history-lines');
  for (const [i, line] of file.lines.entries()) {
    const type = line.old === null && line.current === null ? 'gap' : line.old === null ? 'add' : line.current === null ? 'remove' : 'context';
    const n = type === 'remove' ? i : i - 1;
    const pair = file.lines[n]?.current === null && file.lines[n]?.old != null &&
      file.lines[n + 1]?.old === null && file.lines[n + 1]?.current != null &&
      file.lines[n - 1]?.current !== null && file.lines[n + 2]?.old !== null;
    const other = pair ? file.lines[n === i ? i + 1 : i - 1].text : undefined;
    rows.append(h('div.history-line.' + type, {},
      h('span', {}, String(line.old ?? '')), h('span', {}, String(line.current ?? '')),
      h('b', {}, type === 'add' ? '+' : type === 'remove' ? '−' : ''), sourceLine(line.text, other)));
  }
  if (!file.lines.length) rows.append(note('Empty file.'));
  if (file.truncated) rows.append(note(truncated));
  diff.replaceChildren(rows);
  diff.scrollTo(0, 0);
}

type Options = {
  before?: string;
  compare: (version: string, path?: string) => Promise<VersionDiff>;
  current: () => boolean;
  restore: (version: string, path?: string) => void;
};

/** Always compare against the revision that opened the dialog, including during live updates. */
export function openHistory(parent: HTMLElement, data: VersionList, options: Options) {
  const [head, ...previous] = data.versions;
  const dialog = h<'dialog'>('dialog.live-history', { 'aria-label': 'Version history' });
  const list = h('nav.history-list', { 'aria-label': 'Saved versions' });
  const diff = h('div.history-diff.wrap-lines', { tabindex: 0, 'aria-label': 'Source comparison' });
  const wrap = tool(WrapText, 'Wrap comparison lines', () => {
    wrap.setAttribute('aria-pressed', String(diff.classList.toggle('wrap-lines')));
  });
  wrap.setAttribute('aria-pressed', 'true');
  const files = h<'select'>('select', { 'aria-label': 'Changed file' });
  const comparison = h('div.history-comparison');
  const details = h('div.history-details');
  const footer = h('div.history-footer');
  const close = () => dialog.close();
  const note = (msg: string) => h('p.history-empty', { role: 'status' }, msg);
  const action = (label: string, onClick: () => void, primary = false) =>
    h<'button'>('button.studio-button' + (primary ? '.gold' : ''), { type: 'button', onclick: onClick }, label);
  let selected: SavedVersion;
  let ticket = 0;

  const warn = () => {
    footer.replaceChildren(h('span', { role: 'alert' }, 'The draft changed. Close history and reopen it to compare the new revision.'));
  };
  const confirm = (path?: string) => {
    if (!options.current()) return warn();
    const version = selected.revision;
    const cancel = action('Cancel', () => void load(selected, files.value || undefined));
    const accept = action('Restore and rebuild', () => {
      if (!options.current()) return warn();
      close();
      options.restore(version, path);
    }, true);
    footer.replaceChildren(
      h('span', {}, `Restore ${path ?? 'the entire draft'} from ${short(version)}? Your current save stays in history.`),
      cancel, accept,
    );
    cancel.focus();
  };

  const render = (result: VersionDiff) => {
    const file = result.file!;
    const path = file.path;
    const current = result.files.find((f) => f.path === path)!;
    const single = action('Restore file', () => confirm(path));
    single.disabled = current.before === null;
    if (single.disabled) single.title = 'This file did not exist in that version.';
    const whole = action('Restore version', () => confirm(), true);
    whole.prepend(icon(RotateCcw, 13));
    footer.replaceChildren(h('span', {}, 'Restoring creates a new save. Published games stay unchanged.'), single, whole);
    details.replaceChildren(h('span', {}, size(current.before)), icon(ArrowRight, 12), h('span', {}, size(current.after)));
    renderDiff(diff, file);
  };

  async function load(v: SavedVersion, path?: string) {
    const id = ++ticket;
    selected = v;
    for (const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.version === v.revision));
    comparison.replaceChildren(h('code', {}, short(v.revision)), icon(ArrowRight, 14), h('code', {}, short(head.revision)), h('span', {}, 'Current'));
    diff.replaceChildren(note('Comparing files…'));
    if (!path) files.replaceChildren();
    files.disabled = !path;
    details.replaceChildren();
    footer.replaceChildren();
    const active = () => dialog.open && id === ticket;
    try {
      if (!options.current()) throw Error('A newer save is available. Reopen history to refresh.');
      const result = await options.compare(v.revision, path);
      if (!active()) return;
      if (!path) {
        if (!result.files.length) {
          diff.replaceChildren(note('This version matches the current draft.'));
          return;
        }
        files.replaceChildren(...result.files.map((f) =>
          h('option', { value: f.path }, `${describe(f)} · ${f.path}`)));
        return void load(v, result.files[0].path);
      }
      if (!options.current()) return warn();
      render(result);
    } catch (e) {
      if (active()) diff.replaceChildren(note(e instanceof Error ? e.message : 'Could not load this comparison.'));
    }
  }

  files.onchange = () => void load(selected, files.value);
  for (const v of previous) {
    const author = v.author === 'owner' ? 'You' : v.author === 'collaborator' ? 'Collaborator' : 'Earlier save';
    const button = h('button.history-entry', { type: 'button', title: v.examples.join('\n'), onclick: () => void load(v) },
      h('div', {}, h('i.' + v.build), h('strong', {}, label(v))),
      h('time', {}, v.createdAt ? time.format(v.createdAt) : 'Before automatic history'),
      h('span', {}, author, ' · ', v.build === 'passed' ? 'Built' : v.build === 'failed' ? 'Build failed' : 'Staged', ' · ', h('code', {}, short(v.revision))));
    button.dataset.version = v.revision;
    list.append(button);
  }
  const header = h('header', {}, icon(History, 17), h('h2', {}, 'Version history'), h('span', {}, data.game), tool(X, 'Close history', close));
  const body = previous.length ? h('div.history-body', {},
    h('div.history-column', {}, h('div.history-caption', {}, `${previous.length} previous ${previous.length === 1 ? 'save' : 'saves'}`),
      list, h('div.history-limit', {}, `Up to ${data.maxVersions} saves · ${data.maxBytes / 1048576} MB`)),
    h('div.history-review', {}, comparison, h('div.history-files', {}, icon(FileDiff, 15),
      h('label', {}, files, icon(ChevronDown, 13)), details, wrap), diff, footer)) :
    note('Your first save is here. Make a change to start comparing versions.');
  dialog.append(header, body);
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  parent.append(dialog);
  dialog.showModal();
  if (previous.length) void load(previous.find(v => v.revision === options.before) ?? previous[0]);
}
