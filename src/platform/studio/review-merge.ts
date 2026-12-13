import { Check, ChevronLeft, ChevronRight, GitMerge, X } from 'lucide';
import { h } from '../ui/dom';
import { icon, tool } from './source';
import type { Choice, Reconciliation } from './reconcile';
import './review-merge.css';

type Review = {
  path: string;
  revision: string;
  merge: Reconciliation;
  current(): boolean;
  accept(text: string): void;
};

/** Keep unsaved source in the browser. Show one overlap at a time and never write on selection. */
export function reviewMerge(parent: HTMLElement, review: Review) {
  const { path, merge, revision } = review;
  const dialog = h<'dialog'>('dialog.live-merge', { 'aria-label': 'Review changes' });
  const pane = h('section.merge-pane');
  const counter = h('span', { role: 'status' });
  const note = h('span', { role: 'status' });
  const choices: Choice[] = [];
  let index = 0;
  const total = merge.conflicts.length;
  const prev = tool(ChevronLeft, 'Previous conflict', () => { index--; draw(); });
  const next = tool(ChevronRight, 'Next conflict', () => { index++; draw(); });
  const accept = h<'button'>('button.studio-button.gold', { type: 'button', onclick: () => {
    if (!review.current()) {
      note.textContent = 'Newer changes arrived. Close and review them again.';
      accept.disabled = true;
      return;
    }
    dialog.close();
    review.accept(merge.text(choices));
  } }, 'Apply to editor');
  const source = (lines: string[]) => lines.length ?
    h('pre', { tabindex: 0 }, lines.join('\n') || ' ') : h('p', { class: 'studio-hint' }, 'No lines');
  const draw = () => {
    const entry = merge.conflicts[index];
    const count = choices.filter(Boolean).length;
    counter.textContent = `${index + 1} / ${total} · Line ${entry.line}`;
    note.textContent = count === total ? 'Review your file before saving.' : `${total - count} left to choose`;
    prev.disabled = !index;
    next.disabled = index === total - 1;
    accept.disabled = count !== total;
    const side = (id: Choice, label: string, action: string) => {
      const selected = choices[index] === id;
      const choose = h<'button'>('button.studio-button', {
        type: 'button', 'aria-pressed': String(selected), onclick: () => {
          choices[index] = id;
          draw();
          if (!accept.disabled) accept.focus();
          else if (!next.disabled) next.focus();
          else prev.focus();
        },
      }, selected ? icon(Check, 14) : null, action);
      return h('section.merge-version' + (selected ? '.selected' : ''), {},
        h('header', {}, h('strong', {}, label), choose), source(entry[id]));
    };
    pane.replaceChildren(
      h('details', {}, h('summary', {}, 'Before both edits'), source(entry.base)),
      h('div.merge-sides', {}, side('mine', 'Unsaved', 'Use mine'), side('incoming', 'Remote', 'Use incoming')),
    );
  };
  dialog.append(
    h('header', {}, icon(GitMerge), h('strong', {}, 'Review changes'), h('span', {}, path + ' · ' + revision.slice(0, 7)),
      tool(X, 'Close review', () => dialog.close())),
    h('nav', {}, prev, counter, next, h('span', {}, 'Independent lines are combined automatically.')),
    pane,
    h('footer', {}, note, accept),
  );
  dialog.onclose = () => dialog.remove();
  parent.append(dialog);
  draw();
  dialog.showModal();
}
