import type { Client, ClientKit } from '@platform/client';
import { HERO_ABILITY, activeOf, coolOf, type HeroMove } from '../abilities';
import { HEROES, heroByNumber, usesSaber, type HeroId } from '../defs';
import { GUARD } from '../tuning';
import type { HeroScene } from './state';

import { glyph } from '../../client/glyphs';
import css from './hud.css?raw';

interface Card {
  root: HTMLElement;
  cd: HTMLElement;
  st: HTMLElement;
  was: string;
}

/**
 * The hero HUD, bottom middle (it reads well over the shoulder, under the figure): the hero's
 * name and a slim segmented health bar (what was lost fading after it), the guard's meter (lit
 * while it's up, red when it's broken), and their three powers as round icons with their keys,
 * each darkened by a sweep as it cools down, ringed while one that lasts is on, flaring as it's
 * ready again. It reads this screen's own state:
 * their health, and their movement ability's (`client.me.abilities.hero`: the cooldowns and the
 * meter, counting down here as the server has them).
 */
export function heroHud(scene: HeroScene): ClientKit {
  let el: HTMLElement | null = null;
  let hero: HeroId | null = null;
  let name: HTMLElement;
  let title: HTMLElement;
  let hpBar: HTMLElement;
  let hpN: HTMLElement;
  let hpMax: HTMLElement;
  let unstyle: () => void;
  let guardRow: HTMLElement;
  let guardBar: HTMLElement;
  let cards: Card[] = [];
  const set = (e: HTMLElement, k: string, v: string) => {
    if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v);
  };
  const text = (e: HTMLElement, v: string) => {
    if (e.textContent !== v) e.textContent = v;
  };
  const cls = (e: HTMLElement, c: string, on: boolean) => {
    if (e.classList.contains(c) !== on) e.classList.toggle(c, on);
  };

  const build = (client: Client) => {
    unstyle = client.hud.style(css);
    const layer = client.hud.layer('bfh-hero', 'panels');
    el = document.createElement('div');
    el.className = 'bfh-hero off';
    el.innerHTML = `
      <div class="bfh-top"><div><span class="bfh-name"></span><span class="bfh-title"></span></div><div class="bfh-hp-n"><b></b> <small></small></div></div>
      <div class="bfh-bar bfh-hp"><b></b><i></i></div>
      <div class="bfh-guard-row"><span class="bfh-guard-l">GUARD</span><div class="bfh-bar bfh-guard"><i></i></div></div>
      <div class="bfh-powers"></div>`;
    layer.appendChild(el);
    name = el.querySelector('.bfh-name')!;
    title = el.querySelector('.bfh-title')!;
    hpBar = el.querySelector('.bfh-hp')!;
    hpN = el.querySelector('.bfh-hp-n b')!;
    hpMax = el.querySelector('.bfh-hp-n small')!;
    guardRow = el.querySelector('.bfh-guard-row')!;
    guardBar = el.querySelector('.bfh-guard')!;
  };

  const become = (id: HeroId) => {
    hero = id;
    const h = HEROES[id];
    set(el!, '--blade', h.blade);
    text(name, h.name);
    text(title, h.title);
    const box = el!.querySelector('.bfh-powers')!;
    box.replaceChildren();
    cards = h.powers.map((p, i) => {
      const root = document.createElement('div');
      root.className = 'bfh-p';
      // A sustained power needs the actual held control, available in the touch layout.
      if (!p.hold) root.dataset.touchKey = p.key;
      root.innerHTML = `<div class="ic">
        ${glyph(p.id)}
        <div class="cd"></div><div class="left"></div>
        <span class="key keys-only">${p.key.slice(3)}</span><span class="key pad-only">${['←', '↑', '→'][i]}</span>
      </div><div><div class="nm"></div><div class="short"></div><div class="st"></div></div>`;
      root.querySelector('.nm')!.textContent = p.name;
      root.querySelector('.short')!.textContent = p.short;
      box.appendChild(root);
      return { root, cd: root.querySelector('.cd')!, st: root.querySelector('.st')!, was: '' };
    });
  };

  return {
    name: 'blockfront.heroes.hud',
    frame(client) {
      if (!el) build(client);
      const me = client.me;
      const m = me.abilities[HERO_ABILITY] as unknown as HeroMove | undefined;
      const id = m ? heroByNumber(m.h) : null;
      const show = !!id && !me.dead && !client.replay.playing;
      cls(el!, 'off', !show);
      cls(document.body, 'bfh-on', show);
      if (!show || !id || !m) {
        hero = null;
        return;
      }
      if (id !== hero) become(id);
      const h = HEROES[id];
      // A hero with a blaster has no guard to show.
      cls(el!, 'gun', !usesSaber(id));
      // Health: the bar, and what was lost fading after it (its own, slower transition).
      const fill = Math.max(0, Math.min(1, me.health / (me.maxHealth || h.health)));
      set(hpBar, '--fill', fill.toFixed(3));
      set(hpBar, '--lost', fill.toFixed(3));
      cls(hpBar, 'low', fill < 0.25);
      text(hpN, String(Math.ceil(me.health)));
      text(hpMax, '/ ' + (me.maxHealth || h.health));
      // The guard: up, broken, or at rest.
      const meter = Math.max(0, Math.min(1, m.m / GUARD.meter));
      set(guardBar, '--fill', meter.toFixed(3));
      const broken = !m.g && m.m < 8;
      cls(guardRow, 'broken', broken);
      cls(guardRow, 'up', !broken && !!m.g && client.input.button(2));
      // Each power: cooling (darkened, seconds left), on (lit, what's left of it), or ready.
      h.powers.forEach((p, i) => {
        const c = cards[i];
        if (!c) return;
        const cool = coolOf(m, i);
        const on = activeOf(m, i);
        const state = on > 0 ? 'on' : cool > 0 ? 'cooling' : 'ready';
        cls(c.root, 'on', state === 'on');
        cls(c.root, 'cooling', state === 'cooling');
        cls(c.root, 'ready', state === 'ready');
        if (c.was === 'cooling' && state === 'ready') {
          c.root.classList.remove('just');
          void c.root.offsetWidth;
          c.root.classList.add('just');
        }
        c.was = state;
        set(c.cd, '--cd', state === 'cooling' ? Math.min(1, cool / p.cooldown).toFixed(3) : '0');
        set(c.root, '--on', on > 0 && p.lasts ? Math.min(1, on / p.lasts).toFixed(3) : '0');
        text(c.st, state === 'cooling' ? `${cool.toFixed(cool < 3 ? 1 : 0)} s` : state === 'on' ? (p.hold ? 'HOLDING' : 'ACTIVE') : p.hold ? 'HOLD' : 'READY');
      });
      void scene;
    },
    dispose() {
      unstyle?.();
      el?.remove();
      el = null;
      document.body.classList.remove('bfh-on');
    },
  };
}
