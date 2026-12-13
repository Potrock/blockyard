import { describeCheck } from './playtest-checks';
import { ArrowRight, CircleCheck, FileDiff, WrapText, X } from 'lucide';
import type { ProposalReview, ProposalTest } from '../studio-chat';
import { h } from '../ui/dom';
import { renderDiff } from './history';
import { icon, tool } from './source';
import './proposal.css';

interface Options {
  game: string;
  test: ProposalTest;
  current(): boolean;
  decide(accept: boolean): Promise<void>;
}

type File = ProposalReview['files'][number];
const state = (file: File) => (file.before === null ? 'Added' : file.after === null ? 'Removed' : 'Modified');
const button = (label: string, onclick: () => void, primary = false) =>
  h<'button'>('button.studio-button' + (primary ? '.gold' : ''), { type: 'button', onclick }, label);

/** Keep approval separate from the assistant message. All displayed paths,
 * statuses and file contents come from the normalized changes on the host. */
export function openProposal(parent: HTMLElement, review: ProposalReview, options: Options) {
  const { files, revision } = review;
  const dialog = h<'dialog'>('dialog.live-history.proposal-review', { 'aria-label': 'Review proposal' });
  const close = () => dialog.close();
  const list = h('nav.history-list', { 'aria-label': 'Proposed files' });
  const path = h('code');
  const label = h('span');
  const diff = h('div.history-diff.wrap-lines', { tabindex: 0, 'aria-label': 'Proposed source' });
  const wrap = tool(WrapText, 'Wrap comparison lines', () => {
    wrap.setAttribute('aria-pressed', String(diff.classList.toggle('wrap-lines')));
  });
  wrap.setAttribute('aria-pressed', 'true');
  const note = h('span', { role: 'status' });
  const modes = ['Changes', 'Before', 'After'] as const;
  let mode: (typeof modes)[number] = 'Changes';
  let selected = files[0];
  const tabs = modes.map((m) =>
    button(m, () => {
      mode = m;
      render();
    }),
  );
  const entries = files.map((file) => {
    const size = (value: string | null) => (value === null ? 'absent' : new TextEncoder().encode(value).length.toLocaleString() + ' B');
    const entry = h<'button'>(
      'button.history-entry',
      {
        type: 'button',
        title: file.path,
        onclick: () => {
          selected = file;
          mode = 'Changes';
          render();
        },
      },
      h('div', {}, h('i.' + (file.after === null ? 'failed' : file.before === null ? 'passed' : 'modified')), h('strong', {}, file.path)),
      h('span', {}, state(file) + ' · ' + size(file.before) + ' → ' + size(file.after)),
    );
    list.append(entry);
    return entry;
  });
  function render() {
    label.textContent = state(selected);
    path.textContent = selected.path;
    path.title = selected.path;
    tabs[1].disabled = selected.before === null;
    tabs[2].disabled = selected.after === null;
    entries.forEach((b, i) => b.setAttribute('aria-pressed', String(files[i] === selected)));
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(mode === modes[i])));
    if (mode === 'Changes') renderDiff(diff, selected.diff, 'This comparison is shortened. Open Before or After for the complete file.');
    else {
      const text = mode === 'Before' ? selected.before : selected.after;
      diff.replaceChildren(text ? h('pre.proposal-full', {}, text) : h('p.history-empty', {}, 'Empty file.'));
      diff.scrollTo(0, 0);
    }
  }
  const removed = files.filter((file) => file.after === null).length;
  const count = files.length + (files.length === 1 ? ' file' : ' files');
  note.textContent = removed
    ? 'Applying will remove ' + removed + ' of ' + files.length + ' files.'
    : 'Applies all changes to this draft. The release stays as it is.';
  if (removed) note.classList.add('removes');
  const apply = button('Apply & rebuild', () => void decide(true), true);
  const decline = button('Decline', () => void decide(false));
  const exit = tool(X, 'Close proposal', close);
  const warn = (message: string) => {
    note.textContent = message;
    note.setAttribute('role', 'alert');
  };
  const decide = async (accept: boolean) => {
    if (apply.disabled || decline.disabled) return;
    if (accept && !options.current()) return warn('This draft changed. Decline and ask for a new proposal.');
    apply.disabled = decline.disabled = exit.disabled = true;
    note.textContent = accept ? 'Applying and rebuilding…' : 'Discarding proposal…';
    try {
      await options.decide(accept);
      close();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not complete this request.');
    } finally {
      apply.disabled = decline.disabled = exit.disabled = false;
    }
  };
  const { distances, ticks, checks, seed } = options.test;
  const results = h(
    'div.proposal-test',
    {},
    h('div', {}, icon(CircleCheck, 14), h('strong', {}, 'Playtest passed'), h('span', {}, ticks + ' ticks · seed ' + seed)),
    h('div', {}, distances.map((distance, i) => 'P' + (i + 1) + ' moved ' + distance.toFixed(1) + ' blocks').join(' · ')),
  );
  if (options.test.savedTest) results.append(h('div', {}, 'Test · ' + options.test.savedTest.title));
  if (checks.length) {
    results.append(
      h(
        'details',
        {},
        h('summary', {}, checks.length + ' of ' + checks.length + ' checks passed'),
        ...checks.map((c) => h('div', {}, describeCheck(c))),
      ),
    );
  }
  dialog.append(
    h('header', {}, icon(FileDiff, 16), h('h2', {}, 'Review proposal'), h('span', {}, options.game), exit),
    h(
      'div.history-body',
      {},
      h(
        'div.history-column',
        {},
        h('div.history-caption', {}, count + ' in this proposal'),
        list,
        h('div.history-limit', {}, 'Saved version ', h('code', {}, revision.slice(0, 7))),
      ),
      h(
        'div.history-review',
        {},
        h('div.history-comparison', {}, label, icon(ArrowRight, 12), path),
        h('div.history-files', {}, ...tabs, wrap),
        diff,
        results,
        h('div.history-footer', {}, note, decline, apply),
      ),
    ),
  );
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('cancel', (e) => {
    if (exit.disabled) e.preventDefault();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  parent.append(dialog);
  render();
  dialog.showModal();
  return dialog;
}
