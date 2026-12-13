import { StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { h } from '../ui/dom';
import type { EditorPeer, EditorLocation } from './editor-locations';

export function atCursor(doc: Text, cursor: EditorLocation) {
  const row = doc.line(Math.min(cursor.line, doc.lines));
  return Math.min(row.to, row.from + cursor.column - 1);
}

class Caret extends WidgetType {
  constructor(private peer: EditorPeer) { super(); }

  eq(other: Caret) {
    return this.peer.slot === other.peer.slot && this.peer.name === other.peer.name;
  }

  toDOM() {
    return h('span.peer-caret.ink-' + (this.peer.slot % 8), { 'aria-hidden': true },
      h('span', {}, this.peer.name));
  }
}

export const updateCarets = StateEffect.define<EditorPeer[]>();
export const peerCarets = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(updateCarets)) {
      return Decoration.set(effect.value.map((peer) =>
        Decoration.widget({ widget: new Caret(peer), side: 1 }).range(atCursor(tr.newDoc, peer.cursor!))), true);
    }
    return tr.docChanged ? value.map(tr.changes) : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});
