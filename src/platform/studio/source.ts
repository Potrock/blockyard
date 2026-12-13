import { createElement, File, type IconNode } from 'lucide';
import { h } from '../ui/dom';

export function icon(shape: IconNode, size = 16) {
  return createElement(shape, { width: size, height: size, 'stroke-width': 1.7, 'aria-hidden': 'true' });
}

export function tool(shape: IconNode, label: string, click: () => void, text = '') {
  return h<'button'>('button.studio-tool', { type: 'button', title: label, 'aria-label': label, onclick: click }, icon(shape), text);
}

export const fileSymbol = (path: string) =>
  /\.[jt]sx?$/.test(path) ? h('span.studio-ts', { 'aria-hidden': 'true' }, /\.tsx?$/.test(path) ? 'TS' : 'JS') : icon(File, 14);

export interface Entry {
  name: string;
  run: () => void;
  shape?: IconNode;
}

/** Quick Open searches the current workspace. Entries are actions, never executable source. */
export function quickOpen(parent: HTMLDialogElement, entries: Entry[]) {
  if (parent.querySelector('.studio-quick')) return;
  const input = h<'input'>('input.studio-input', {
    placeholder: 'Go to a file or view…',
    'aria-label': 'Search files and views',
    autocomplete: 'off',
  });
  const results = h('div.studio-results');
  const modal = h<'dialog'>('dialog.studio-quick', { 'aria-label': 'Quick open' }, input, results);
  let index = 0;
  const search = () => {
    const query = input.value.trim().toLowerCase();
    const items = entries.filter((v) => v.name.toLowerCase().includes(query));
    index = 0;
    results.replaceChildren(
      ...items.map((item, i) =>
        h(
          'button.studio-file',
          {
            'aria-pressed': String(i === 0),
            onclick: () => {
              modal.close();
              item.run();
            },
          },
          item.shape ? icon(item.shape, 15) : fileSymbol(item.name),
          h('span', {}, item.name),
        ),
      ),
    );
    if (!items.length) results.append(h('p.studio-hint', {}, 'No files or views found.'));
  };
  input.oninput = search;
  input.onkeydown = (e) => {
    const rows = results.querySelectorAll('button');
    if (!rows.length || e.isComposing || !['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Enter') return rows[index].click();
    rows[index].setAttribute('aria-pressed', 'false');
    index = (index + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length;
    rows[index].setAttribute('aria-pressed', 'true');
    rows[index].scrollIntoView({ block: 'nearest' });
  };
  modal.onclose = () => modal.remove();
  modal.onclick = (e) => {
    if (e.target === modal) modal.close();
  };
  parent.append(modal);
  search();
  modal.showModal();
  input.focus();
}

/** Use the same pair of pane dividers for local and remote workspaces. */
export function dividers(workspace: HTMLElement) {
  const center = workspace.querySelector('.studio-center')!;
  for (const side of ['left', 'right'] as const) {
    const left = side === 'left';
    const panel = workspace.querySelector<HTMLElement>(left ? '.studio-sidebar' : '.studio-tools')!;
    const label = left ? 'Explorer width' : 'Inspector width';
    const splitter = h<'div'>('div.studio-divider.' + side, {
      role: 'separator',
      tabIndex: 0,
      'aria-label': label,
      'aria-orientation': 'vertical',
      title: label + ' · Double-click to reset',
    });
    // Widths are percentages so they continue to fit after a window resize.
    const key = '--' + side + '-width';
    const ratio = () => (panel.offsetWidth * 100) / workspace.clientWidth;
    const adjust = (percentage: number) => {
      workspace.style.setProperty(key, Math.min(left ? 27 : 42, Math.max(0, percentage)) + '%');
      splitter.setAttribute('aria-valuenow', String(Math.round(ratio())));
    };
    splitter.setAttribute('aria-valuenow', String(Math.round(ratio())));
    splitter.ondblclick = () => {
      workspace.style.removeProperty(key);
      splitter.setAttribute('aria-valuenow', String(Math.round(ratio())));
    };
    splitter.onpointerdown = (e) => {
      if (e.button !== 0) return;
      splitter.setPointerCapture(e.pointerId);
      const bounds = workspace.getBoundingClientRect();
      splitter.onpointermove = (m) => adjust((100 * (left ? m.clientX - bounds.left : bounds.right - m.clientX)) / bounds.width);
      splitter.onlostpointercapture = () => {
        splitter.onpointermove = null;
      };
    };
    splitter.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      adjust(ratio() + (left === (e.key === 'ArrowRight') ? 2 : -2));
    };
    if (left) center.before(splitter);
    else center.after(splitter);
  }
}
