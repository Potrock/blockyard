import { EditorState, Compartment, Transaction } from '@codemirror/state';
import { textEdits } from './reconcile';
import { atCursor, peerCarets, updateCarets } from './peer-carets';
import type { EditorPeer, EditorLocation } from './editor-locations';
import { EditorView, lineNumbers, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap } from '@codemirror/view';
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, openSearchPanel, searchKeymap } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { ChevronRight, Folder, Search, WrapText, X } from 'lucide';
import { h } from '../ui/dom';
import { fileSymbol, icon, tool } from './source';

const nameOf = (path: string) => path.split('/').pop()!;

const colors = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier], color: '#c9a3eb' },
  { tag: [t.typeName, t.className, t.namespace], color: '#84d3ca' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#ebce9c' },
  { tag: [t.string, t.regexp], color: '#c2dba0' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#eab48a' },
  { tag: [t.propertyName, t.variableName], color: '#a6c8ed' },
  { tag: t.comment, color: '#8b939c', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#b3b7be' },
]);

const theme = EditorView.theme(
  {
    '&': { flex: '1 1 0', minHeight: '0', color: '#dedee0', backgroundColor: 'var(--ed-bg)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { font: '13px/1.7 var(--ed-mono)', fontVariantLigatures: 'none', overflow: 'auto' },
    '.cm-content': { caretColor: '#fafafa', padding: '10px 0 35vh' },
    '.cm-line': { paddingLeft: '9px', paddingRight: '22px' },
    '.cm-gutters': { color: '#74777f', background: 'transparent', border: 'none', userSelect: 'none' },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '42px', paddingRight: '8px' },
    '.cm-activeLine': { background: '#ffffff09' },
    '.cm-activeLineGutter': { background: 'transparent', color: '#d3d4d9' },
    '.cm-tooltip': { background: '#232326', color: '#d6d6de', border: '1px solid #44444a', borderRadius: '6px' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { background: '#35455e', color: '#f4f6fc' },
    '.cm-cursor': { borderLeftColor: '#eee' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { background: '#374e6e' },
    '.cm-matchingBracket': { outline: '1px solid #777b7e', color: '#fff' },
    '.cm-panels': { background: '#242428', color: '#e2e2e2', borderColor: '#363638', font: '12px var(--sans)' },
    '.cm-textfield, .cm-button': { background: '#17171a', border: '1px solid #47474b', borderRadius: '4px', color: 'inherit' },
  },
  { dark: true },
);

// Some input methods insert a complete document as text instead of firing
// paste. In Chromium the native edit creates a block for every newline before
// the editor can virtualize them. Send large inserts through one undo step.
const bulkInput = EditorView.domEventHandlers({
  beforeinput(event, view) {
    if (!event.cancelable || event.isComposing || event.inputType !== 'insertText' || view.state.readOnly) return false;
    if (!event.data || event.data.length < 4096 || !event.data.includes('\n')) return false;
    view.dispatch(view.state.replaceSelection(event.data), { userEvent: 'input.paste', scrollIntoView: true });
    return true;
  },
});

const codeExtensions = [
  theme,
  lineNumbers(),
  highlightActiveLine(),
  highlightActiveLineGutter(),
  drawSelection(),
  foldGutter(),
  history(),
  closeBrackets(),
  bracketMatching(),
  highlightSelectionMatches(),
  EditorState.tabSize.of(2),
  syntaxHighlighting(colors),
  bulkInput,
];

/** Edit a JSON document without laying out every row of a large pack. The
 * expression grammar supplies colour and folding only. Imports use JSON.parse. */
export function jsonEditor(label: string, doc: string, change?: () => void) {
  const view = new EditorView({
    doc,
    extensions: [
      codeExtensions,
      matchMedia('(max-width: 660px)').matches ? EditorView.lineWrapping : [],
      EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
      keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, ...searchKeymap, indentWithTab]),
      javascriptLanguage.configure({ top: 'SingleExpression' }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) change?.();
      }),
    ],
  });
  view.dom.classList.add('studio-json');
  return {
    dom: view.dom,
    get value() {
      return view.state.doc.toString();
    },
    read(): unknown {
      try {
        return JSON.parse(this.value);
      } catch (error) {
        if (error instanceof SyntaxError) {
          const position = error.message.match(/\bposition (\d+)/);
          const anchor = Math.min(Number(position?.[1] ?? view.state.doc.length), view.state.doc.length);
          view.dispatch({ selection: { anchor }, scrollIntoView: true });
          view.focus();
        }
        throw error;
      }
    },
    format(print: (value: unknown) => string) {
      const insert = print(this.read());
      if (this.value !== insert) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert } });
    },
    find: () => openSearchPanel(view),
    select() {
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      view.focus();
    },
    dispose: () => view.destroy(),
  };
}

/** The same TypeScript editor for local and hosted sources. A tab holds editor state only in memory. */
export class SourcesView {
  onCursor?: (line: number, column: number) => void;
  readonly tree = h('nav.studio-tree', { 'aria-label': 'Project files' });
  readonly tabs = h('nav.studio-tabs', { 'aria-label': 'Open files' });
  readonly actions = h('div.studio-file-actions');
  readonly position = h('span.studio-position');
  private crumbs = h('div.studio-crumbs');
  private bar = h('div.studio-filebar');
  readonly body = h('div.studio-doc', {}, this.bar);
  private view?: EditorView;
  private path = '';
  private paths: string[] = [];
  private cache = new Map<string, { state: EditorState; top: number; left: number }>();
  private openTabs: string[] = [];
  private readonly lock = new Compartment();
  private writable = true;
  private readonly wrap = new Compartment();
  private wrapped = matchMedia('(max-width: 760px)').matches;
  private marks = new Set<string>();
  private rows = new Map<string, HTMLElement>();

  constructor(
    private select: (path: string) => void | boolean,
    private change: (content: string) => void,
    private save: () => void,
    private blank?: () => void,
  ) {
    const find = tool(Search, 'Find in file', () => this.find());
    const wrap = tool(WrapText, 'Word wrap', () => {
      this.wrapped = !this.wrapped;
      wrap.setAttribute('aria-pressed', String(this.wrapped));
      this.view?.dispatch({ effects: this.wrap.reconfigure(this.wrapped ? EditorView.lineWrapping : []) });
    });
    wrap.setAttribute('aria-pressed', String(this.wrapped));
    this.bar.append(this.crumbs, this.actions, find, wrap);
  }

  private makeState(path: string, doc: string) {
    return EditorState.create({
      doc,
      extensions: [
        codeExtensions,
        peerCarets,
        autocompletion({ defaultKeymap: false, maxRenderedOptions: 16 }),
        EditorView.contentAttributes.of({ 'aria-label': path, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              this.save();
              return true;
            },
          },
          ...closeBracketsKeymap,
          ...completionKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        this.lock.of(EditorState.readOnly.of(!this.writable)),
        this.wrap.of(this.wrapped ? EditorView.lineWrapping : []),
        /\.[jt]sx?$/.test(path) ? javascript({ typescript: /\.tsx?$/.test(path), jsx: /x$/.test(path) }) : [],
        EditorView.updateListener.of((u) => {
          if (u.docChanged) this.change(u.state.doc.toString());
          if (u.selectionSet || u.docChanged) this.cursor(u.state);
        }),
      ],
    });
  }

  private cursor(state: EditorState) {
    const n = state.selection.main.head;
    const line = state.doc.lineAt(n);
    this.position.textContent = 'Ln ' + line.number + ', Col ' + (n - line.from + 1);
    this.onCursor?.(line.number, n - line.from + 1);
  }

  /** Describe a saved selection by line numbers without copying source into a chat. */
  selection() {
    const state = this.view?.state;
    if (!state || !this.path) return;
    const { from, to } = state.selection.main;
    return {
      kind: 'source' as const, path: this.path,
      from: state.doc.lineAt(from).number,
      to: state.doc.lineAt(Math.max(from, to - 1)).number,
    };
  }

  showCarets(peers: EditorPeer[]) {
    this.view?.dispatch({ effects: updateCarets.of(peers) });
  }

  goTo(cursor: EditorLocation) {
    if (!this.view || this.path !== cursor.path) return;
    const anchor = atCursor(this.view.state.doc, cursor);
    this.view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
    this.view.focus();
  }

  get value() {
    return this.view?.state.doc.toString() ?? '';
  }

  /** Start undo at the new remote base. Mapping a previous whole-file paste through an
   * incoming edit can strand remote characters in the wrong lines on Undo. Keep the
   * unsaved delta as one undoable edit and a manual conflict decision as a separate edit. */
  receive(remote: string, text: string, review = false) {
    const view = this.view;
    if (!view) return;
    const before = this.value, { scrollTop, scrollLeft } = view.scrollDOM;
    const selection = view.state.selection.map(view.state.changes(textEdits(before, text)));
    let state = this.makeState(this.path, remote);
    const append = (value: string) => {
      const from = state.doc.toString();
      if (value !== from) state = state.update({ changes: textEdits(from, value), annotations: isolateHistory.of('full') }).state;
    };
    if (review) append(before);
    append(text);
    state = state.update({ selection, annotations: Transaction.addToHistory.of(false) }).state;
    view.setState(state);
    view.scrollDOM.scrollTop = scrollTop;
    view.scrollDOM.scrollLeft = scrollLeft;
    this.cursor(state);
  }

  find() {
    if (this.view) openSearchPanel(this.view);
  }

  focus() {
    this.view?.focus();
  }

  readOnly(locked: boolean) {
    this.writable = !locked;
    this.view?.dispatch({ effects: this.lock.reconfigure(EditorState.readOnly.of(locked)) });
  }

  /** Build the tree once per directory listing. Typing only changes the file markers. */
  list(paths: string[]) {
    if (this.paths.length === paths.length && this.paths.every((p, i) => p === paths[i])) return;
    this.paths = paths;
    const valid = new Set(paths);
    this.openTabs = this.openTabs.filter((path) => valid.has(path));
    for (const path of this.cache.keys()) if (!valid.has(path)) this.cache.delete(path);
    this.tree.replaceChildren();
    this.rows.clear();
    const dirs = new Map<string, HTMLElement>([['', this.tree]]);
    for (const path of paths) {
      const parts = path.split('/');
      const name = parts.pop()!;
      let parent = this.tree;
      let dir = '';
      for (const part of parts) {
        dir += part + '/';
        if (!dirs.has(dir)) {
          const folder = h('details.studio-folder', { open: true }, h('summary', {}, icon(ChevronRight, 13), icon(Folder, 14), part));
          dirs.set(dir, folder);
          parent.append(folder);
        }
        parent = dirs.get(dir)!;
      }
      const row = h(
        'button.studio-file',
        { type: 'button', title: path, onclick: () => this.select(path) },
        fileSymbol(path),
        h('span', {}, name),
      );
      parent.append(row);
      this.rows.set(path, row);
    }
  }

  mark(path: string, edited: boolean) {
    if (this.marks.has(path) === edited) return;
    if (edited) this.marks.add(path);
    else this.marks.delete(path);
    this.rows.get(path)?.classList.toggle('edited', edited);
    for (const tab of this.tabs.children) {
      if ((tab as HTMLElement).dataset.path === path) tab.classList.toggle('edited', edited);
    }
  }

  /** Opening a visual tab leaves file selection, scroll and undo history intact. */
  activate(path = '') {
    if (path && !this.openTabs.includes(path)) this.openTabs.push(path);
    for (const [file, row] of this.rows) {
      row.setAttribute('aria-pressed', String(file === path));
      row.classList.toggle('edited', this.marks.has(file));
    }
    this.tabs.replaceChildren(
      ...this.openTabs.map((file) => {
        const sel = h(
          'button',
          { title: file, 'aria-pressed': String(file === path), onclick: () => this.select(file) },
          fileSymbol(file),
          nameOf(file),
        );
        const tab = h('div.studio-tab', { 'data-path': file }, sel);
        tab.classList.toggle('edited', this.marks.has(file));
        if (this.openTabs.length > 1 || this.blank) {
          tab.append(
            tool(X, 'Close ' + file, () => {
              const index = this.openTabs.indexOf(file);
              this.openTabs.splice(index, 1);
              this.cache.delete(file);
              if (file !== path) {
                if (path && this.openTabs.length === 1 && !this.blank) this.activate(path);
                else tab.remove();
              } else if (this.openTabs.length) {
                const accepted = this.select(this.openTabs[Math.min(index, this.openTabs.length - 1)]);
                if (accepted === false) this.openTabs.splice(index, 0, file);
              } else this.blank?.();
            }),
          );
        }
        return tab;
      }),
    );
  }

  show(project: string, path: string, content: string) {
    this.activate(path);
    this.crumbs.replaceChildren(
      h('span', {}, project),
      ...path.split('/').flatMap((part) => [icon(ChevronRight, 12), h('span', {}, part)]),
    );
    const old = this.view;
    if (old && this.path === path && old.state.doc.toString() === content) {
      old.requestMeasure();
      return;
    }
    if (old && this.path !== path && this.openTabs.includes(this.path)) {
      this.cache.set(this.path, { state: old.state, top: old.scrollDOM.scrollTop, left: old.scrollDOM.scrollLeft });
      // Bound memory on larger remote projects even with many tabs open.
      while (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value!);
    }
    const prior = this.cache.get(path);
    this.cache.delete(path);
    const restore = prior && prior.state.doc.toString() === content ? prior : null;
    this.path = path;
    const state = restore?.state ?? this.makeState(path, content);
    if (old) old.setState(state);
    else this.view = new EditorView({ state, parent: this.body });
    const view = this.view!;
    if (restore) {
      view.dispatch({
        effects: [
          this.lock.reconfigure(EditorState.readOnly.of(!this.writable)),
          this.wrap.reconfigure(this.wrapped ? EditorView.lineWrapping : []),
        ],
      });
    }
    view.scrollDOM.scrollTop = restore?.top ?? 0;
    view.scrollDOM.scrollLeft = restore?.left ?? 0;
    this.cursor(state);
    this.tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  dispose() {
    this.view?.destroy();
    this.view = undefined;
    this.cache.clear();
  }
}
