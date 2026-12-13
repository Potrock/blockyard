import { lastPlayed } from '../ui/recent';
import { SocketLink } from './link';

/** A server address may already specify a game. */
export function gameAddress(server: string) {
  try {
    return new URL(server).pathname.replace(/\/+$/, '') !== '';
  } catch {
    return false;
  }
}
function defaultServer(): string | null {
  const built = (import.meta.env.VITE_GAME_SERVER as string | undefined)?.replace(/\/+$/, '');
  if (built) return built;
  if (!import.meta.env.DEV) return null;
  const port = (import.meta.env.VITE_DEV_GAME_PORT as string | undefined) ?? '8787';
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:${port}`;
}

export function launchTarget(url: URL) {
  const given = url.searchParams.get('server');
  const base = given ? (gameAddress(given) ? null : given.replace(/\/+$/, '')) : defaultServer();
  const picked = url.searchParams.get('game') ?? (base ? lastPlayed() : null);
  return { given, base, picked };
}

interface Opening {
  address: string;
  link: Promise<SocketLink>;
  controller: AbortController;
  timeout: ReturnType<typeof setTimeout>;
}
let pending: Opening | undefined,
  started = false;

function take() {
  const opening = pending;
  pending = undefined;
  if (opening) {
    clearTimeout(opening.timeout);
    globalThis.removeEventListener?.('pagehide', cancelOpening);
  }
  return opening;
}

export function cancelOpening() {
  const opening = take();
  if (!opening) return;
  opening.controller.abort();
  void opening.link.then(
    (link) => link.close(),
    () => {},
  );
}

/** Only the first public room explicitly selected by the page can open
 * early. Never call for hover, uploaded frames, private rooms or retries. */
export function beginOpening(address: string) {
  if (pending || started) return false;
  const controller = new AbortController();
  const link = SocketLink.connect(address, controller.signal);
  // The runtime handles a refusal when it takes ownership of this attempt.
  link.catch(() => {});
  pending = { address, link, controller, timeout: setTimeout(cancelOpening, 6000) };
  globalThis.addEventListener?.('pagehide', cancelOpening, { once: true });
  return true;
}

export async function connectRoom(address: string, signal: AbortSignal) {
  started = true;
  if (signal.aborted || pending?.address !== address) cancelOpening();
  signal.throwIfAborted();
  const early = take();
  if (!early) return SocketLink.connect(address, signal);
  const cancel = () => early.controller.abort(signal.reason);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await early.link;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
