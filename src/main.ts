import { isHandheld } from './platform/settings';
import { Refused } from './platform/client/link';
import type { Runtime, Carry } from './platform/runtime';
import type { GameEntry } from './platform/api/client';
import { selectGame } from './platform/client/selection';
import { FrameHost } from './platform/ui/frame-host';
import { reportErrors } from './platform/client/errors';
import { devGames, games } from './games/browser';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

// What goes wrong here is reported to the game server (client/errors.ts).
reportErrors('page');

// A phone or tablet: the touch controls' hints and settings from the start (the runtime keeps it up to date).
document.body.classList.toggle('touch-mode', isHandheld());

// Uploaded games run in a sandboxed frame (their code never runs in this page: ui/frame-host.ts).
const frames = new FrameHost(o => start(o.hidden, o.carry));

async function start(hidden: GameEntry[], carry: Carry | null = null) {
  const selection = await selectGame(canvas, ui, games, hidden, carry);
  if (!selection) return;
  // The iframe already has its own renderer. Only built-in games need one
  // in this page, including when a visitor switches back to the catalog.
  if (selection.frame) return frames.start(selection.frame);
  const { Runtime } = await import('./platform/runtime');
  if (import.meta.env.DEV) Runtime.onStart = (rt) => ((window as unknown as { __game: Runtime }).__game = rt);
  Runtime.frames = (o) => frames.start(o);
  await Runtime.enter(selection);
}

// The catalog: each game's meta, and its client code loaded when it's picked. Development games
// open by id (`?game=gallery`) and aren't in a production build at all.
(import.meta.env.DEV ? devGames() : Promise.resolve([]))
  .then((hidden) => start(hidden))
  .catch((err: unknown) => {
    console.error(err);
    // Turned away by the server: the home page has said why.
    if (err instanceof Refused) return;
    const box = document.createElement('div');
    box.className = 'screen';
    const msg = document.createElement('div');
    msg.className = 'error-box';
    msg.textContent = `Failed to start the engine.\n\n${err instanceof Error ? `${err.message}\n\n${err.stack ?? ''}` : String(err)}\n\nThis game needs a browser with WebGL2 and WebAssembly SIMD (recent Chrome, Edge, Firefox or Safari).`;
    box.append(msg);
    ui.replaceChildren(box);
  });
