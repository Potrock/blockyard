import type { GameEntry } from '../api/client';
import type { Carry, FrameOpen } from '../runtime';
import { ROOM_CODE } from '../net/protocol';
import { PREVIEW_ID } from '../package/link';
import { TitleScreen } from '../ui/home';
import { errorContext } from './errors';
import { launchTarget } from './opening';
import { entryOf, packagedEntry, packagedVersion, webOrigin } from './packaged';

export type Selection = NonNullable<Awaited<ReturnType<typeof selectGame>>>;

/** Resolve a hub link without loading a 3D renderer. Both a direct visit and
 * a switch use the same catalog, private room rules and release metadata. */
export async function selectGame(
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
  games: GameEntry[],
  hidden: GameEntry[],
  carried: Carry | null,
) {
  let url = new URL(location.href);
  const { given, base, picked } = launchTarget(url);
  // Development games open by id but aren't listed in the launcher (a server names one too:
  // `?server=ws://host&game=highnoon`).
  const find = (id: string | null) => [...games, ...hidden].find((g) => g.meta.id === id);
  const home = () => new TitleScreen(
    ui, games.map(g => g.meta), (id) => find(id)?.meta, base ? webOrigin(base) : undefined,
  );
  // A direct Studio link needs neither an active room nor the renderer
  // behind the editor. Defer even the resolution of a recent hosted game.
  const target = url.searchParams.get('studio');
  let landing: TitleScreen | undefined;
  if (!carried && target && (['local', 'connect', 'market', 'example', 'remix', 'play'].includes(target) || PREVIEW_ID.test(target))) {
    landing = home();
    await landing.startInStudio(target);
    url = new URL(location.href);
  }
  if (!base && !given) {
    (landing ?? home()).local(find(picked)?.meta.id ?? games[0].meta.id);
    return null;
  }
  // A game this page wasn't built with may be one the server hosts built (uploaded: see
  // client/packaged.ts), open by id; it stays in the catalog, not listed, while the page is open.
  const fetchPackaged = async (origin: string, id: string) => {
    const entry = await packagedEntry(origin, id).catch((err: unknown) => (console.warn(err), null));
    if (entry && !find(id)) hidden.push(entry);
    return entry;
  };
  let offline = false;
  if (picked && !find(picked) && base) {
    try {
      const entry = await packagedEntry(webOrigin(base), picked);
      if (entry && !find(picked)) hidden.push(entry);
    } catch {
      offline = true;
    }
  }
  const listed = find(picked) ?? games[0];
  const room = url.searchParams.get('room');
  const own = room && listed.meta.instances && ROOM_CODE.test(room) ? room : null;
  // An invite link into a copy of the public game (started while it was full) names the copy.
  const shard = own ? 0 : Number(url.searchParams.get('shard')) || 0;
  // The home page at once, showing the game loading (it stays up when switching games).
  const title = carried?.title ?? landing ?? home();
  // Uploaded games the server lists join the catalog (after the page's own), as the home page finds them.
  title.onListed = (entries) => {
    for (const e of entries) {
      if (games.some((g) => g.meta.id === e.id)) continue;
      const at = hidden.findIndex((g) => g.meta.id === e.id);
      if (at >= 0) hidden.splice(at, 1);
      games.push(entryOf(e));
    }
  };
  // A stale recent item can fall back to the first game. An explicit link
  // should explain what happened and leave every other card usable.
  if (base && picked && url.searchParams.has('game') && !find(picked)) {
    const preview = PREVIEW_ID.test(picked);
    const message = offline
      ? 'Could not reach the game server.'
      : preview
        ? 'This preview is offline. The creator can restart it from Studio.'
        : 'This game is unavailable at this link.';
    if (carried) throw new Error(message);
    title.select(picked, preview ? 'Live preview' : 'Community game');
    title.failed(message, (next) => {
      if (next !== picked) {
        url.searchParams.delete('room');
        url.searchParams.delete('shard');
      }
      url.searchParams.set('game', next);
      location.assign(url);
    });
    return null;
  }
  title.select(listed.meta.id, listed.meta.title, !!carried?.resume);
  // What an error report says (client/errors.ts): where to send it, the game on screen.
  if (base) errorContext.server = webOrigin(base);
  errorContext.game = listed.meta.id;
  errorContext.version = packagedVersion(listed) ?? null;
  const frame: FrameOpen | null =
    base && packagedVersion(listed)
      ? {
          id: listed.meta.id,
          version: packagedVersion(listed),
          room: own,
          shard,
          server: base,
          carry: carried ?? { title },
          canvas,
          ui,
          games,
          hidden,
        }
      : null;
  return { canvas, ui, games, hidden, carried, title, frame, base, given, listed, own, shard, find, fetchPackaged };
}
