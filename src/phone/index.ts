import type { Input } from '../platform/player/input';
import { h } from '../platform/ui/dom';
import type { HomeScreen } from '../platform/ui/home';
import type { GameHud } from '../platform/ui/hudkit';
import type { PauseMenu } from '../platform/ui/pause';
import { layout, PhonePad, player, type Reading, type Screen } from './layout';
import './phone.css';

interface Game {
  game: string;
  teams: string[];
  title: HomeScreen;
  input: Input;
  hud: GameHud;
  pause: PauseMenu;
  signal: AbortSignal;
  mode(): string;
  ready(): boolean;
  watching(): boolean;
  restart: boolean;
  play(): void;
  resume(): void;
}

/** Only this part of the separately supplied browser SDK crosses the adapter boundary. */
interface Room {
  qrSVG: string;
  joinCode: string | null;
  joinURL: string;
  expires: string;
  on(type: 'input', fn: (f: { playerId: string; input: Reading }) => void): void;
  on(type: 'event', fn: (f: { playerId: string; event: string }) => void): void;
  on(type: 'connection', fn: (f: { state: string }) => void): void;
  on(type: 'error', fn: (f: { code?: string }) => void): void;
  view(id: string, view: object): void;
  remove(id: string): void;
  close(): void;
}
type Seats = Map<string, { id: string; connected: boolean }> & { online: boolean; close(): void };
interface Sdk {
  createRoom(options: object): Promise<Room>;
  trackPlayers(room: Room, options: { changed(all: Seats): void }): Seats;
}

const relay: string = import.meta.env.PHONE_RELAY;
const moduleUrl = '/phone/0.40.3/src/relay-host.mjs';

// The test fixture listens on a second loopback port. Production stays on the disclosed origin.
class RoomSocket extends WebSocket {
  constructor(url: string) {
    const endpoint = new URL(url);
    if (relay.startsWith('http:') ? endpoint.protocol !== 'ws:' || endpoint.hostname !== '127.0.0.1'
      : endpoint.origin !== relay.replace(/^https:/, 'wss:')) throw Error('Unexpected phone relay.');
    super(url);
  }
}

export function phoneControls(g: Game) {
  const { title, hud, input, pause, signal } = g;
  const ice = g.game === 'blockice';
  if (!ice && g.game !== 'blockjam') return;
  const widget = ice ? 'ice-pick' : 'jam-pick';
  const pad = new PhonePad();
  let room: Room | undefined, seats: Seats | undefined, owner: string | undefined;
  let paired = false, failed = false, attempt = 0, shown: Screen | undefined;
  let expiry: number | undefined;

  const button = () => h<'button'>('button.phone-button', { onclick: open }, 'Use a phone');
  const launch = button(), badge = button();
  badge.classList.add('phone-badge');
  badge.hidden = true;
  const dialog = h<'dialog'>('dialog.phone-panel', { 'aria-labelledby': 'phone-title' });
  document.body.append(badge, dialog);
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.oncancel = () => { if (!owner) end(); };

  function screen(): Screen {
    if (!title.guestPlay || !g.ready() || document.hidden || dialog.open ||
        document.activeElement?.matches('input, textarea, select, [contenteditable]')) return 'wait';
    if (g.mode() === 'title') {
      return title.guestPlay.closest('dialog[open]') && !title.guestPlay.disabled ? 'ready' : 'wait';
    }
    if (document.querySelector('dialog[open]')) return 'wait';
    if (g.mode() === 'paused') return 'paused';
    if (g.mode() !== 'playing') return 'wait';
    if (hud.screenOpen) return hud.activeWidget(widget) ? 'teams' : 'wait';
    if (hud.scoreboardPinned) return 'final';
    if (!input.locked) return 'wait';
    return g.watching() ? 'watch' : 'play';
  }

  // Names, event payloads and button indices supplied by the phone never select a page element.
  function action(event: string) {
    const now = screen();
    if (now !== shown) return;
    if (now === 'ready' && event === 'play') {
      input.use('pad');
      g.play();
    } else if (now === 'paused' && event === 'resume') {
      input.use('pad');
      g.resume();
    } else if ((now === 'paused' || now === 'final') && g.restart && event === 'restart') {
      input.use('pad');
      pause.onRestart?.();
    } else if (now === 'watch') {
      if (event === 'teams') pad.tap('Y');
      if (event === 'view') pad.tap('LB');
      if (event === 'pause') pad.tap('Start');
    } else if (now === 'teams') {
      const data = hud.activeWidget(widget);
      if (!data) return;
      const teams = data.teams;
      const team = /^team[0-3]$/.test(event) && Array.isArray(teams) && teams[Number(event[4])];
      if (team && typeof team === 'object' && !Array.isArray(team) && !team.disabled && typeof team.id === 'string') {
        input.use('pad');
        hud.onWidgetAction?.(widget, 'team', team.id);
      } else if (['rookie', 'pro', 'allstar'].includes(event)) hud.onWidgetAction?.(widget, 'level', event);
      else if (event === 'watch') {
        input.use('pad');
        hud.onWidgetAction?.(widget, 'watch', '');
      }
    }
  }

  function status(text: string) {
    launch.textContent = badge.textContent = text;
  }

  function end() {
    attempt++;
    clearTimeout(expiry);
    pad.clear();
    paired = failed = false;
    owner = shown = undefined;
    seats?.close();
    seats = undefined;
    const old = room;
    room = undefined;
    dialog.close();
    dialog.replaceChildren();
    status('Use a phone');
    old?.close();
  }

  function panel(heading: string, message: string, primary?: string, run?: () => void, cancel = 'Cancel') {
    const actions = h('div.phone-actions', {},
      h('button', { onclick: () => owner ? dialog.close() : end() }, cancel),
      primary ? h('button', { onclick: run }, primary) : null);
    dialog.replaceChildren(h('strong', {}, player.playerLabel + '  /  ' + (ice ? 'Block Ice' : 'Block Jam')),
      h('h2#phone-title', { 'aria-live': 'polite' }, heading), h('p', {}, message), actions);
    if (!dialog.open) dialog.showModal();
    return actions;
  }

  function open() {
    if (!title.guestPlay) return;
    pad.clear();
    if (owner) {
      panel(paired ? 'Phone connected' : 'Reconnecting…',
        paired ? 'Your phone shares player one with the controls on this screen.' : 'Return on the same phone. Disconnect to pair another one.',
        'Disconnect', end, 'Back');
    } else {
      const service = relay.startsWith('http:') ? 'the local test relay.' : 'Controller+ at controller.plus. The service counts QR joins.';
      panel(failed ? 'Phone unavailable' : 'Play with a phone',
        'Connect opens a room on ' + service + ' It handles pairing, the phone layout and input. Anyone with the invite can control P1. No app or sign-in needed.',
        failed ? 'Retry' : 'Connect', connect);
    }
  }

  function fail() {
    const playing = owner && !dialog.open;
    end();
    if (playing) {
      failed = true;
      return status('Phone offline · Retry');
    }
    panel('Phone unavailable', 'Check the connection or try a new room. Your local controls still work.', 'Retry', connect);
  }

  async function connect() {
    failed = false;
    const ticket = ++attempt;
    panel('Connecting…', 'Waiting for the phone service. You can cancel and play here at any time.');
    try {
      const sdk: Sdk = await import(/* @vite-ignore */ moduleUrl);
      if (ticket !== attempt) return;
      const active = await sdk.createRoom({
        game: { id: 'sports-pad', name: 'Sports controls' }, relay, maxPlayers: 1, localControllers: false, peer: false,
        WebSocketImpl: RoomSocket,
        fetchImpl: (url: string, init: RequestInit) => fetch(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' }),
      });
      if (ticket !== attempt) return active.close();
      room = active;
      const actions = panel('Scan to play', 'Scan with your phone camera. Choose Join in your browser, then Play or Skip.');
      const qr = h<'img'>('img', { alt: 'Phone pairing code' });
      qr.onerror = () => {
        if (room !== active) return;
        if (active.joinURL?.startsWith(relay + '/')) qr.replaceWith(h('small', {}, active.joinURL));
        else if (!active.joinCode) fail();
        else qr.remove();
      };
      qr.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(active.qrSVG);
      actions.before(qr);
      if (active.joinCode) actions.before(h('div.phone-code', {}, 'Enter code ', h('b', {}, active.joinCode)));
      if (active.expires) expiry = window.setTimeout(fail, Date.parse(active.expires) - Date.now());
      seats = sdk.trackPlayers(active, { changed(all) {
        if (active !== room) return;
        if (owner && all.online && !all.has(owner)) return end();
        const was = owner;
        owner ??= all.keys().next().value;
        const connected = !!owner && all.online && !!all.get(owner)?.connected;
        if (was && paired === connected) return;
        paired = connected;
        pad.clear();
        shown = undefined;
        if (!owner && !all.online) panel('Reconnecting…', 'Waiting for the phone service.');
        else if (!owner && !actions.isConnected) fail();
        else if (owner) {
          dialog.close();
          dialog.replaceChildren();
          status(player.playerLabel + (paired ? ' · Connected' : ' · Reconnecting…'));
        }
      } });
      active.on('input', ({ playerId, input }) => {
        if (active === room && paired && playerId === owner && shown === 'play' && screen() === 'play') pad.update(input);
      });
      active.on('event', ({ playerId, event }) => {
        if (active !== room || !paired || owner !== playerId) return;
        if (event === 'controller-leave') return active.remove(playerId);
        action(event);
      });
      active.on('connection', ({ state }) => {
        if (active === room && (state === 'disconnected' || state === 'moved')) fail();
      });
      active.on('error', ({ code }) => { if (active === room && code) fail(); });
    } catch {
      if (ticket === attempt) fail();
    }
  }

  window.addEventListener('pagehide', end, { signal });
  signal.addEventListener('abort', () => {
    end();
    launch.remove();
    badge.remove();
    dialog.remove();
  });

  return () => {
    if (!title.guestPlay) {
      launch.remove();
      badge.hidden = true;
      if (room || dialog.open) end();
      return null;
    }
    if (!launch.isConnected) title.guestPlay.after(launch);
    if (room && g.mode() === 'title' && !title.guestPlay.closest('dialog[open]')) end();
    badge.hidden = g.mode() === 'title' || g.mode() === 'console' || (!room && !failed && g.mode() !== 'paused' && !hud.screenOpen);
    if (!room || !paired || !owner) return null;
    const now = screen();
    if (shown !== now) {
      pad.clear();
      shown = now;
      try { room.view(owner, layout(now, ice, g.teams, g.restart)); } catch { fail(); }
    }
    return now === 'play' || now === 'watch' ? pad.read() : null;
  };
}
