import { h } from './dom';
import { characterView } from './characterview';
import type { Cosmetic } from '../cosmetics';
import { emoteClip, emotes, type Emote } from '../character/emotes';
import type { CharacterLook } from '../character/look';

export interface DressedAvatar {
  look: CharacterLook;
  wear: Cosmetic[];
  carrying: boolean;
}

/** Five small portraits of the actual visitor, in the game's uniform. Draw
 * once per appearance. No extra renderer or readbacks while playing. */
export class GestureMenu {
  private readonly row = h('div.gesture-row');
  readonly card = h(
    'section.pause-card.gesture-card.hidden',
    {},
    h('div.gesture-heading', {}, h('h3', {}, 'Gestures'), h('span.keys-only', {}, 'Try ', h('kbd', {}, '/emote wave'))),
    this.row,
  );
  private readonly acknowledgment = h('div.gesture-sent.hidden', { role: 'status' });
  private dress = '';
  private queued = 0;
  private timer = 0;
  onSelect?: (action: Emote) => void;

  constructor(parent: HTMLElement) {
    parent.append(this.acknowledgment);
  }

  show(person: DressedAvatar | null) {
    this.stop();
    this.card.classList.toggle('hidden', !person);
    if (!person) return;
    const { look, wear, carrying } = person;
    const key = JSON.stringify([look, wear.map((w) => w.id), carrying]);
    if (key === this.dress) return;
    this.row.replaceChildren();
    const queue = emotes.map((action) => {
      const tile = h<'canvas'>('canvas', { width: 216, height: 216, 'aria-hidden': 'true' });
      const hint = '/emote ' + action.key;
      const button = h('button.gesture-choice', { title: hint, onclick: () => this.onSelect?.(action) }, tile, h('span', {}, action.label));
      this.row.append(button);
      return () => {
        const pose = emoteClip(action, carrying);
        const yaw = pose === action.clip ? action.yaw : -action.yaw;
        characterView().draw(tile, look, wear, { pose, time: action.time, yaw });
      };
    });
    this.dress = '';
    const next = () => {
      if (!this.card.isConnected) return;
      queue.shift()?.();
      if (queue.length) this.queued = requestAnimationFrame(next);
      else this.dress = key;
    };
    this.queued = requestAnimationFrame(next);
  }

  stop() {
    cancelAnimationFrame(this.queued);
    this.acknowledgment.classList.add('hidden');
    window.clearTimeout(this.timer);
  }

  /** In first person, acknowledge without forcing a camera change. */
  confirm(action: Emote) {
    if (!this.acknowledgment.isConnected) return;
    const c = h<'canvas'>('canvas', { width: 180, height: 180, 'aria-hidden': 'true' });
    const src = this.row.children[emotes.indexOf(action)]?.querySelector('canvas');
    if (src) c.getContext('2d')?.drawImage(src, 0, 0, 180, 180);
    const note = this.acknowledgment;
    note.replaceChildren(c, action.label);
    note.classList.remove('hidden');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => note.classList.add('hidden'), 1350);
  }
}
