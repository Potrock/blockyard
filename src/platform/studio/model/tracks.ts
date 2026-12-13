import { ListMusic } from 'lucide';
import { h } from '../../ui/dom';
import { tool } from '../source';
import { ModelSession, snapTime } from './session';

interface Hooks {
  pause(): void;
  pick(part: number, time: number, target?: number, copy?: boolean): void;
  hint(text: string): void;
}

const fraction = (n: number) => Math.min(1, Math.max(0, n));

/** A compact dope sheet. Pointer moves only move a marker. The key is
 * committed on release so a complete drag stays one undo step. */
export class MotionTracks {
  readonly root = h('div.ms-tracks', { hidden: true, 'aria-label': 'Part timelines' });
  readonly toggle = tool(
    ListMusic,
    'Show all tracks',
    () => {
      this.open = !this.open;
      this.draw();
      if (this.open) this.hooks.hint('Pick a key or drag to retime it. Hold Alt to copy. Shift disables snapping.');
    },
    'Tracks',
  );
  private open = false;
  private cancel?: () => void;
  private selected?: HTMLElement;
  private keys = new Map<number, HTMLElement>();

  constructor(
    private s: ModelSession,
    private hooks: Hooks,
  ) {
    this.toggle.setAttribute('aria-expanded', 'false');
  }

  cancelDrag() {
    if (!this.cancel) return false;
    this.cancel();
    return true;
  }

  cursor() {
    if (!this.open) return;
    this.root.style.setProperty('--playhead', (100 * this.s.time) / this.s.rig.duration + '%');
    const active = this.keys.get(this.s.time);
    if (this.selected !== active) {
      this.selected?.classList.remove('at-time');
      active?.classList.add('at-time');
      this.selected = active;
    }
  }

  draw() {
    this.cancelDrag();
    const { root, toggle, s } = this;
    const top = root.scrollTop;
    toggle.setAttribute('aria-expanded', String(this.open));
    toggle.setAttribute('aria-pressed', String(this.open));
    toggle.title = this.open ? 'Hide part timelines' : 'Show all tracks';
    root.hidden = !this.open;
    this.keys.clear();
    this.selected = undefined;
    root.replaceChildren();
    if (!this.open) return;
    const points = new Set<number>([0, s.rig.duration]);
    const rows: HTMLElement[] = [];
    for (const [index, part] of s.design.parts.entries()) {
      const keys = s.keys(part);
      if (!keys.length && s.index !== index) continue;
      const label = h(
        'button.ms-track-label',
        {
          type: 'button',
          'aria-label': 'Select track ' + part.id,
          title: part.id,
          onclick: () => this.hooks.pick(index, s.time),
        },
        part.id,
      );
      const lane = h('div.ms-track-lane');
      const pos = (x: number) => {
        const box = lane.getBoundingClientRect();
        return snapTime(fraction((x - box.left) / box.width) * s.rig.duration);
      };
      // After Escape, releasing a captured pointer may still send a click
      // to the lane. Only a press begun on its empty space should scrub.
      let scrub = false;
      lane.onpointerdown = (e) => {
        scrub = e.target === lane;
      };
      lane.onclick = (e) => {
        if (scrub && e.target === lane) this.hooks.pick(index, pos(e.clientX));
      };
      const row = h('div.ms-track', { 'data-selected': String(s.index === index) }, label, lane);
      for (const { at } of keys) {
        points.add(at);
        const button = h<'button'>('button.ms-pin', {
          type: 'button',
          title: part.id + ' · ' + at + 's',
          'aria-label': part.id + ' at ' + at + ' seconds',
          style: { left: (100 * at) / s.rig.duration + '%' },
        });
        // Keyboard and assistive activation. Pointer clicks finish on pointerup.
        button.onclick = (e) => {
          if (!e.detail) this.hooks.pick(index, at);
        };
        button.onkeydown = (e) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const amount = e.key === 'ArrowRight' ? 1 : -1;
          const next = Math.min(s.rig.duration, Math.max(0, snapTime(at + amount * (e.shiftKey ? 0.1 : 0.01))));
          this.hooks.pick(index, at, next, e.altKey);
          this.keys.get(s.time)?.focus({ preventScroll: true });
        };
        button.onpointerdown = (e) => {
          if (e.button !== 0 || this.cancel) return;
          e.preventDefault();
          this.hooks.pause();
          const id = e.pointerId;
          const rect = lane.getBoundingClientRect();
          const start = rect.left + (at / s.rig.duration) * rect.width;
          let next = at,
            moved = false;
          button.setPointerCapture(id);
          button.onpointermove = (m) => {
            if (m.pointerId !== id) return;
            const delta = m.clientX - e.clientX;
            if (!moved && Math.abs(delta) < 4) return;
            moved = true;
            next = pos(start + delta);
            if (!m.shiftKey) {
              let distance = ((m.pointerType === 'touch' ? 8 : 5) * s.rig.duration) / rect.width;
              for (const t of points)
                if (t !== at && Math.abs(t - next) < distance) {
                  distance = Math.abs(t - next);
                  next = t;
                }
            }
            button.style.left = (100 * next) / s.rig.duration + '%';
            button.classList.add('drag');
            button.dataset.time = next + 's';
          };
          const cancel = () => {
            button.onpointermove = button.onpointerup = button.onpointercancel = button.onlostpointercapture = null;
            if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
            button.style.left = (100 * at) / s.rig.duration + '%';
            button.classList.remove('drag');
            this.cancel = undefined;
          };
          button.onpointercancel = button.onlostpointercapture = this.cancel = cancel;
          button.onpointerup = (up) => {
            if (up.pointerId !== id) return;
            cancel();
            this.hooks.pick(index, at, moved ? next : undefined, e.altKey || up.altKey);
          };
        };
        lane.append(button);
        if (index === s.index) this.keys.set(at, button);
      }
      rows.push(row);
    }
    root.append(...rows);
    root.scrollTop = top;
    const selected = rows.find((row) => row.dataset.selected === 'true');
    if (selected && (selected.offsetTop < top || selected.offsetTop + selected.offsetHeight > root.clientHeight + top))
      root.scrollTop = selected.offsetTop - (root.clientHeight - selected.offsetHeight) / 2;
    this.cursor();
  }
}
