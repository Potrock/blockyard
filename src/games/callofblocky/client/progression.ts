import CSS from './progression.css?raw';
import type { IconRef } from '@platform';
import type { Client, ClientKit } from '@platform/client';

/**
 * XP on each player's screen, drawn from what the server sends (`progression.ts`: it alone
 * decides who earned what; this only shows it). Client code rather than a widget: it animates
 * (the bar filling, gains popping in one after another, the level-up bursting in), shows the
 * unlocks' own pictures (`hud.icon`), and none of it needs to reach anyone else's screen.
 *
 * - `xp`: their level and XP (the bar and badge, bottom left over the health), with `gains` just
 *   earned for the ticker by the crosshair ("+100 KILL", "+50 HEADSHOT"), in gold.
 * - `xp.level`: a level-up, and what it unlocked, across the top.
 * - `xp.match`: at the end of a match, the XP it earned by what for, and the bar from where they
 *   started, under the final scores.
 */

type Gain = [amount: number, label: string];
interface XpState {
  level: number;
  into: number;
  need: number;
  total: number;
  guest: boolean;
  gains?: Gain[];
}
interface LevelUp {
  level: number;
  unlocks: { kind: string; id: string; name: string; icon?: IconRef }[];
}
interface MatchXp extends XpState {
  from: number;
  lines: [label: string, count: number, amount: number][];
  earned: number;
}

const KIND: Record<string, string> = { primary: 'Primary', sidearm: 'Sidearm', melee: 'Blade', lethal: 'Lethal', outfit: 'Outfit' };

/** An element: `tag.class.class`, then children (text or elements). */
function el(spec: string, ...children: (Node | string | null)[]): HTMLElement {
  const [tag, ...classes] = spec.split('.');
  const e = document.createElement(tag || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const c of children) if (c !== null) e.append(c);
  return e;
}
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Brass up an octave, for a level-up. */
function fanfare(client: Client) {
  client.audio.define('level_up', (s) => {
    const notes: [number, number, number][] = [
      [311, 0, 0.1],
      [392, 0.1, 0.1],
      [466, 0.2, 0.1],
      [622, 0.3, 0.7],
      [784, 0.3, 0.7],
      [932, 0.3, 0.7],
    ];
    for (const [f, delay, duration] of notes) {
      s.tone({ wave: 'sawtooth', from: f, to: f * 1.004, duration, volume: 0.09, delay, lowpass: 2600, attack: 0.012, vibrato: duration > 0.3 ? { rate: 6, depth: 5 } : undefined });
    }
    s.noise({ duration: 0.6, delay: 0.3, filter: 'highpass', from: 6000, to: 3000, volume: 0.05 });
  });
}

/** The XP HUD, as a kit of the game's own (`client.ts` lists it). */
export function progressionHud(): ClientKit {
  let unstyle: (() => void) | null = null;
  let frame: ((dt: number) => void) | null = null;
  return {
    name: 'callofblocky.progression',
    setup(client) {
      unstyle = client.hud.style(CSS);
      fanfare(client);
      frame = draw(client);
    },
    frame(_client, dt) {
      frame?.(dt);
    },
    dispose() {
      unstyle?.();
    },
  };
}

/** Puts the XP HUD on this screen and listens for the server's word; returns what runs each frame. */
function draw(client: Client): (dt: number) => void {
  const layer = client.hud.layer('xp');
  layer.classList.add('cob-xp');
  // (A replay on screen, the kill cam: the XP HUD steps aside with the rest of the live HUD.)
  let hiddenForReplay = false;

  // The bar and badge.
  const badgeNum = el('span.xp-badge-num', '1');
  const badge = el('div.xp-badge', el('span.xp-badge-lv', 'LV'), badgeNum);
  const fill = el('div.xp-fill');
  const fresh = el('div.xp-new');
  const text = el('div.xp-text');
  const bar = el('div.xp-bar', badge, el('div.xp-body', el('div.xp-track', fresh, fill), text));
  bar.style.display = 'none';
  layer.append(bar);
  let shown: XpState | null = null;

  const pct = (s: XpState) => (s.need > 0 ? Math.max(0, Math.min(1, s.into / s.need)) : 1);
  const showBar = (s: XpState) => {
    const up = shown !== null && s.level > shown.level;
    bar.style.display = '';
    badgeNum.textContent = String(s.level);
    badge.classList.toggle('max', s.need === 0);
    if (up) {
      badge.classList.remove('bump');
      void badge.offsetWidth;
      badge.classList.add('bump');
      // A new level: the bar starts again from empty.
      fill.style.transition = fresh.style.transition = 'none';
      fill.style.width = fresh.style.width = '0%';
      void fill.offsetWidth;
      fill.style.transition = fresh.style.transition = '';
    }
    // What's new shows white at once, then the gold catches up.
    fresh.style.width = `${pct(s) * 100}%`;
    fill.style.width = `${pct(s) * 100}%`;
    text.textContent = s.need > 0 ? `${num(s.into)} / ${num(s.need)} XP` : `Top level · ${num(s.total)} XP`;
    shown = s;
  };

  // The ticker.
  const ticker = el('div.xp-ticker');
  layer.append(ticker);
  let sum = 0;
  let sumEl: HTMLElement | null = null;
  let fadeAt = 0;
  let queue: Gain[] = [];
  let nextLine = 0;
  let fadeTimer = 0;
  const clearTicker = () => {
    window.clearTimeout(fadeTimer);
    ticker.replaceChildren();
    ticker.classList.remove('fade');
    sum = 0;
    sumEl = null;
    queue = [];
  };
  const tick = (gains: Gain[]) => {
    if (ticker.classList.contains('fade')) clearTicker();
    queue.push(...gains);
    fadeAt = client.time + 2.4 + queue.length * 0.09;
  };

  // A level-up. (It's shown next frame: one that came with the match's end goes on its card instead.)
  let levelUp: HTMLElement | null = null;
  let levelUpUntil = 0;
  let pending: LevelUp | null = null;
  const unlockCard = (u: LevelUp['unlocks'][number], i: number) => {
    const card = el(`div.xp-lu-card.${u.kind}`, u.icon ? client.hud.icon(u.icon) : null, el('div.xp-lu-text', el('span.xp-lu-kind', `${KIND[u.kind] ?? u.kind} unlocked`), el('span.xp-lu-name', u.name)));
    card.style.animationDelay = `${350 + i * 140}ms`;
    return card;
  };
  const showLevelUp = (d: LevelUp) => {
    levelUp?.remove();
    const cards = d.unlocks.map(unlockCard);
    levelUp = el(
      'div.xp-levelup',
      el('div.xp-lu-head', el('div.xp-lu-title', 'LEVEL UP!'), el('div.xp-lu-burst', el('span.xp-lu-num', String(d.level)))),
      cards.length ? el('div.xp-lu-unlocks', ...cards) : el('div.xp-lu-new', 'KEEP GOING'),
    );
    layer.append(levelUp);
    levelUpUntil = client.time + 4.5 + cards.length * 0.3;
    client.audio.play('level_up');
  };

  // The match's XP.
  let card: HTMLElement | null = null;
  let matchIn = false;
  const showMatch = (m: MatchXp) => {
    card?.remove();
    clearTicker();
    // (A level-up still showing gives way to the card, where the match's own go.)
    levelUp?.remove();
    levelUp = null;
    matchIn = true;
    const lines = m.lines.map(([label, count, amount], i) => {
      const e = el('div.xp-m-line', `${label}${count > 1 ? ` ×${count}` : ''}`, el('b', `+${num(amount)}`));
      e.style.animationDelay = `${300 + i * 70}ms`;
      return e;
    });
    const was = el('div.xp-was');
    const mfill = el('div.xp-fill');
    const up = m.level - m.from;
    // From where the match started (when it's the same level), to where they are now.
    const start = up > 0 ? 0 : Math.max(0, m.into - m.earned);
    mfill.style.width = m.need > 0 ? `${(start / m.need) * 100}%` : '100%';
    was.style.width = m.need > 0 ? `${(start / m.need) * 100}%` : '0%';
    card = el(
      'div.xp-match',
      el('div.xp-m-head', el('span.xp-m-title', 'THIS MATCH'), el('span.xp-m-total', `+${num(m.earned)} XP`)),
      lines.length ? el('div.xp-m-lines', ...lines) : el('div.xp-m-lines', el('span.xp-m-none', 'No XP earned this match.')),
      el(
        'div.xp-m-level',
        el(`div.xp-badge${m.need === 0 ? '.max' : ''}`, el('span.xp-badge-lv', 'LV'), el('span.xp-badge-num', String(m.level))),
        el('div.xp-track', mfill, was),
        up > 0 ? el('span.xp-m-up', up > 1 ? `+${up} LEVELS` : 'LEVEL UP') : el('span.xp-m-up', m.need > 0 ? `${num(m.need - m.into)} to go` : 'TOP LEVEL'),
      ),
      m.guest ? el('div.xp-m-note', 'Guest progress lasts for this visit. Sign in on the home page to save it.') : null,
    );
    layer.append(card);
    void mfill.offsetWidth;
    mfill.style.width = `${pct(m) * 100}%`;
  };

  client.on('xp', (d) => {
    if (!obj(d) || typeof d.level !== 'number') return;
    const s = d as unknown as XpState;
    showBar(s);
    if (Array.isArray(s.gains) && s.gains.length) tick(s.gains);
  });
  client.on('xp.level', (d) => {
    if (!obj(d) || typeof d.level !== 'number' || !Array.isArray(d.unlocks)) return;
    // Several at once (a big win): all their unlocks, the newest level.
    const l = d as unknown as LevelUp;
    pending = pending ? { level: l.level, unlocks: [...pending.unlocks, ...l.unlocks] } : l;
  });
  client.on('xp.match', (d) => {
    if (obj(d) && typeof d.level === 'number' && Array.isArray(d.lines)) showMatch(d as unknown as MatchXp);
  });

  return (dt: number) => {
    const replaying = client.replay.playing;
    if (replaying !== hiddenForReplay) {
      hiddenForReplay = replaying;
      layer.style.visibility = replaying ? 'hidden' : '';
    }
    const now = client.time;
    // A level-up: on its own, or (at the end of a match) on the match's card.
    if (pending) {
      const l = pending;
      pending = null;
      if (matchIn && card) {
        if (l.unlocks.length) card.append(el('div.xp-m-unlocks', ...l.unlocks.map(unlockCard)));
      } else showLevelUp(l);
    }
    matchIn = false;
    // A new match (a restart): what was up for the last one goes.
    if (client.events.some((e) => e.t === 'reset')) {
      clearTicker();
      card?.remove();
      card = null;
    }
    bar.style.visibility = client.me.id ? '' : 'hidden';
    // The ticker's lines, one after another.
    nextLine -= dt;
    while (queue.length && nextLine <= 0) {
      const [n, label] = queue.shift()!;
      sum += n;
      if (!sumEl) {
        sumEl = el('div.xp-sum');
        ticker.prepend(sumEl);
      }
      sumEl.textContent = `+${num(sum)} XP`;
      sumEl.classList.remove('bump');
      void sumEl.offsetWidth;
      sumEl.classList.add('bump');
      const line = el('div.xp-line', label);
      ticker.append(line);
      // No more than a handful at once: the oldest go.
      while (ticker.children.length > 7) ticker.children[1].remove();
      nextLine = 0.09;
    }
    if (sumEl && !queue.length && now > fadeAt && !ticker.classList.contains('fade')) {
      ticker.classList.add('fade');
      fadeTimer = window.setTimeout(clearTicker, 500);
    }
    if (levelUp && now > levelUpUntil) {
      const going = levelUp;
      levelUp = null;
      going.classList.add('out');
      window.setTimeout(() => going.remove(), 520);
    }
  };
}
