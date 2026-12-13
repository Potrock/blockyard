import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Eye, Map as MapIcon, RotateCcw } from 'lucide';
import { h } from '../ui/dom';
import { tool } from './source';
import type { PlayerView } from './player-view';
import './viewfinder.css';

const moves = {
  KeyW: [1, 0, 0],
  KeyS: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  KeyE: [0, 0, 1],
  KeyQ: [0, 0, -1],
};

/** Only a focused player viewport can consume movement shortcuts. A still
 * preview needs no animation loop until a key or direction button is held. */
export class Viewfinder {
  private readonly map = tool(MapIcon, 'Map view', () => this.choose(false), 'Map');
  private readonly eyes = tool(Eye, 'Player view', () => this.choose(true), 'Player');
  private readonly origin = tool(RotateCcw, 'Return to spawn', () => this.reset());
  private readonly directions = h('div.viewfinder-pad', { 'aria-label': 'Move camera' });
  private readonly hint = h('div.viewfinder-hint', {}, 'Drag to look  ·  WASD move  ·  Q / E height');
  private readonly bar = h('div.viewfinder-switch', {}, this.map, this.eyes, this.origin);
  private pressed = new Set<string>();
  private fingers = new Map<number, string>();
  private last = 0;
  private drag?: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean };
  private enabled = false;
  active = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private viewport: HTMLElement,
    private camera: () => PlayerView | undefined,
    private invalidate: () => void,
    private change: () => void,
  ) {
    this.viewport.append(this.bar, this.hint, this.directions);
    for (const [key, shape, label] of [
      ['KeyW', ArrowUp, 'Move forward'],
      ['KeyA', ArrowLeft, 'Move left'],
      ['KeyS', ArrowDown, 'Move back'],
      ['KeyD', ArrowRight, 'Move right'],
      ['KeyE', ChevronUp, 'Raise camera'],
      ['KeyQ', ChevronDown, 'Lower camera'],
    ] as const) {
      const button = tool(shape, label, () => {});
      button.dataset.key = key;
      button.onpointerdown = (e) => {
        if (e.button !== 0) return;
        button.setPointerCapture(e.pointerId);
        this.fingers.set(e.pointerId, key);
        this.invalidate();
      };
      button.onlostpointercapture = (e) => this.fingers.delete(e.pointerId);
      button.onclick = (e) => {
        if (e.detail === 0) {
          const [forward, right, up] = moves[key];
          this.camera()?.move(forward, right, up);
          this.invalidate();
        }
      };
      this.directions.append(button);
    }
    this.canvas.addEventListener('keydown', (e) => {
      if (!this.active || !this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      const cam = this.camera();
      if (!cam) return;
      if (Object.hasOwn(moves, e.code)) this.pressed.add(e.code);
      else if (e.key === 'Home') cam.reset();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') cam.yaw += e.key === 'ArrowLeft' ? 0.065 : -0.065;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        cam.pitch = Math.max(-1.53, Math.min(1.53, cam.pitch + (e.key === 'ArrowUp' ? 0.065 : -0.065)));
      else return;
      this.invalidate();
      e.preventDefault();
    });
    this.canvas.addEventListener('keyup', (e) => this.pressed.delete(e.code));
    this.canvas.addEventListener('blur', () => this.pressed.clear());
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || !this.enabled || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        this.zoom(Math.exp(-0.0011 * e.deltaY));
      },
      { passive: false },
    );
  }
  show(enabled: boolean, active = false) {
    this.stop();
    this.enabled = enabled;
    this.active = active;
    this.bar.hidden = !enabled;
    this.hint.hidden = this.directions.hidden = !enabled || !active;
    this.origin.hidden = !active;
    this.viewport.classList.toggle('player-camera', active);
    this.map.setAttribute('aria-pressed', String(!active));
    this.eyes.setAttribute('aria-pressed', String(active));
    this.canvas.tabIndex = enabled && active ? 0 : -1;
    this.canvas.setAttribute(
      'aria-label',
      enabled && active
        ? 'Player view. Drag or use arrows to look. WASD to move, Q and E to fly. Home to return to spawn.'
        : '3D preview. Drag to turn.',
    );
  }
  choose(active: boolean) {
    this.show(this.enabled, active);
    if (this.enabled && active) this.canvas.focus({ preventScroll: true });
    this.change();
    this.invalidate();
  }
  private reset() {
    this.camera()?.reset();
    this.canvas.focus({ preventScroll: true });
    this.invalidate();
  }
  stop() {
    this.pressed.clear();
    this.fingers.clear();
    this.drag = undefined;
    this.last = 0;
  }
  zoom(by: number) {
    const camera = this.camera();
    if (!camera) return;
    camera.zoom = Math.max(0.66, Math.min(3, camera.zoom * by));
    this.invalidate();
  }
  down(e: PointerEvent) {
    const cam = this.camera();
    if (!cam || this.drag) return;
    if (this.enabled) this.canvas.focus({ preventScroll: true });
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false };
  }
  move(e: PointerEvent) {
    const cam = this.camera(),
      d = this.drag;
    if (!cam || !d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && dx * dx + dy * dy < 16) return;
    d.moved = true;
    const scale = 2.45 / (Math.max(210, this.canvas.clientHeight) * cam.zoom);
    cam.yaw = d.yaw - dx * scale;
    cam.pitch = Math.max(-1.53, Math.min(1.53, d.pitch - dy * scale));
    this.invalidate();
  }
  up(e: PointerEvent) {
    if (this.drag?.id !== e.pointerId) return false;
    const tapped = !this.drag.moved;
    this.drag = undefined;
    return tapped;
  }
  tick(now: number) {
    if (!this.active || !this.enabled || (!this.pressed.size && !this.fingers.size)) {
      this.last = 0;
      return false;
    }
    let f = 0,
      r = 0,
      y = 0;
    for (const key of [...this.pressed, ...this.fingers.values()]) {
      const [a, b, c] = moves[key as keyof typeof moves];
      f += a;
      r += b;
      y += c;
    }
    const dt = this.last ? Math.min(70, now - this.last) : 16;
    this.last = now;
    const speed = (0.0075 * dt) / Math.max(1, Math.hypot(f, r, y));
    this.camera()?.move(speed * f, speed * r, speed * y);
    return true;
  }
}
