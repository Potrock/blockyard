import { ChevronLeft, ChevronRight, createElement, LockKeyhole, Play, Plus, Search, UsersRound, X, type IconNode } from 'lucide';
import { h } from './dom';
import { AccountCorner } from './account';
import { FriendFeed } from './friend-feed';
import { GamePicks } from './game-picks';
import type { Destination, SocialSummary } from '../community';
import { Profile, tally, type Earned } from './profile';
import type { Locker, Look } from './locker';
import { avatarCode, avatarLook, parseAvatar, presetAvatar } from '../avatar';
import { WearCatalog, cosmeticGame } from '../client/wear';
import type { GameMeta } from '../api/types';
import { hintChips, keyHints, type GameControls } from './controls';
import type { MyGamesPanel } from './mygames';
import { LibraryPanel, type LibraryState } from './library';
import { notePlayed, recentGames } from './recent';
import { GameShelf, cardSource, genres } from './shelf';
import { hintGames } from './game-hints';
import { PREVIEW_ID, type PackageEntry } from '../package/link';

/** Playing on a game server: the home page asks for a name, and says who's on. */
export interface OnlineOptions {
  /** The server (`wss://host`), to ask how many are playing each game. */
  server: string;
  /** The game on show. */
  game: string;
  /** In a room a player started of their own: its code (else the public game). */
  room: string | null;
  /** A game with rooms of players' own: start one (`true`), or go back to the public game. */
  onRoom?: (own: boolean) => void;
  onVisit?: (destination: Destination) => void;
}

const icon = (shape: IconNode) => createElement(shape, { 'aria-hidden': 'true' });

/** How many of the game's control hints the home page shows before "more". */
const HINTS = 6;

/** What the home page shows for one game (and does when played or another game is picked). */
export interface HomeGame extends GameControls {
  current: string;
  /** Its name (for a game not in the list: a development preview). */
  title?: string;
  onPlay: () => void;
  onPick: (id: string) => void;
  online?: OnlineOptions | null;
  /** Uploaded by a player (not built into the site): it may be reported. */
  uploaded?: boolean;
  /**
   * Shown without bringing the page up: the player is already in the game, on the way to another
   * of its rooms (`client.rooms.go`), and play carries on there. The page is ready behind for when
   * they leave the game.
   */
  quiet?: boolean;
}

/**
 * What a game's runtime needs of the home page: `TitleScreen` in a page of the site's own, and in
 * an uploaded game's sandboxed frame a stand-in that passes each call to the page around it
 * (client/remote-title.ts).
 */
export interface HomeScreen {
  readonly root: HTMLElement;
  /** The library or editor covers the game. Loading can continue without drawing. */
  readonly covered: boolean;
  /** The built-in launch control, only after the guest status is known. */
  readonly guestPlay?: HTMLButtonElement;
  onListed: ((entries: PackageEntry[]) => void) | null;
  show(g: HomeGame): void;
  select(id: string, title?: string, quiet?: boolean): void;
  progress(fraction: number, text: string): void;
  setReady(): void;
  present(names: string[]): void;
  failed(text: string, onPick: (id: string) => void): void;
  busy(text: string, seconds: number): Promise<string | null>;
  hide(): void;
  name(): string;
  avatar(): string;
}

/**
 * One library survives each switch. The hero and the join dialog follow the same
 * selection while the runtime connects, loads a world and enables Play.
 */
export class TitleScreen implements HomeScreen {
  readonly root: HTMLElement;
  private nameInput: HTMLInputElement;
  private page = h('div.home-page');
  private join = h<'dialog'>('dialog.home-join', { 'aria-labelledby': 'join-title' });
  private joinTitle = h('h2#join-title');
  private poster = h('div.home-poster');
  private notice = h('div.home-notice', { role: 'status' });
  private launch: HTMLButtonElement;
  private privateRoom: HTMLButtonElement;
  private friends: HTMLButtonElement;
  private friendCount = h('b.home-friend-count', { hidden: true, 'aria-hidden': 'true' });
  private invitation = h('div.home-invitation', { hidden: true, role: 'status' });
  private feed = new FriendFeed((s) => this.social(s), () => this.community?.refreshSoon());
  private arriving?: Destination;
  private picks = new GamePicks((choices) => {
    this.shelf.mark(choices.saved);
    if (this.library.open) this.library.update(this.libraryState());
  }, (label) => { this.notice.textContent = label; });
  private cover: HTMLElement;
  private upgradeCover = '';
  private kicker: HTMLElement;
  private heading: HTMLElement;
  private tagline: HTMLElement;
  private status: HTMLElement;
  private actions: HTMLElement;
  private rooms: HTMLElement;
  private hints: HTMLElement;
  private shelf: GameShelf;
  private hero: HTMLElement;
  private online: HTMLElement;
  /** Who you are: sign in, or your account. */
  private account: AccountCorner;
  /** For a guest: what's kept, and a way to sign in. */
  private guest: HTMLElement;
  /** The game on show's achievements (how many, how many earned): opens the profile. */
  private feats: HTMLElement;
  private profile: Profile;
  private locker?: Locker;
  private community?: import('./community').CommunityPanel;
  private studio?: import('../studio/editor').Studio;
  /** An uploaded game needs the final Play button's position to receive its own click. */
  onPlayBounds?: () => void;
  readonly covered = true;
  /** An uploader's games (the account menu's "Your games"). */
  private mygames?: MyGamesPanel;
  private library = new LibraryPanel();
  private players: ReadonlyMap<string, number> | null = null;
  /** Under an uploaded game: report it. */
  private report = h('div.home-report');
  private createButton: HTMLButtonElement;
  private askedDirectory = new URL(location.href).searchParams.has('directory');
  /**
   * Games the server hosts built (uploaded) and lists, which the page wasn't built with: they've
   * joined the shelf (their entries, for the runtime's catalog).
   */
  onListed: ((entries: PackageEntry[]) => void) | null = null;
  private catalog: WearCatalog;
  private earnedGames = new Map<string, GameMeta>();
  private lookRequest = 0;
  /** What they wear (their account's once signed in; a guest's, kept in this browser). */
  private look: Look;
  private owned: string[] = [];
  /** Their face, beside the name: opens the locker. */
  private face = h('canvas.home-face') as HTMLCanvasElement;
  private faceQueued = false;
  /** What the player has earned, as last asked (null: a guest, or not asked yet). */
  private earned: Earned | null = null;
  private fill: HTMLElement;
  private label: HTMLElement;
  private button: HTMLButtonElement;
  private ready = false;
  private title = 'the game';
  private poll?: AbortController;
  private game: HomeGame | null = null;
  private selected = '';
  /** A fresh choice can stop a slow connection before it starts generating the old world. */
  onOpeningPick: ((id: string) => void) | null = null;
  /** A game picked during a step that has to finish before we can hand over the renderer. */
  private pending: string | null = null;
  /** Who's in the room on show (a room of a player's own), as last said. */
  private here: string | null = null;

  constructor(
    parent: HTMLElement,
    private games: GameMeta[],
    /** A preview can use a community game's details without adding it to the shelf. */
    private lookup: (id: string) => GameMeta | undefined,
    private openingServer?: string,
  ) {
    this.cover = h('div.home-cover');
    this.kicker = h('div.home-kicker');
    this.heading = h('h1.home-title', { 'aria-live': 'polite' });
    this.tagline = h('p.home-tagline');
    this.status = h('div.home-status', { role: 'status' });
    this.fill = h('span.home-play-fill');
    this.label = h('span.home-play-label', {}, 'Starting the engine…');
    this.button = h('button.home-play', { disabled: true, onclick: () => void this.play() }, this.fill, this.label) as HTMLButtonElement;
    this.nameInput = this.makeName();
    this.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) void this.play();
    });
    this.nameInput.addEventListener('input', () => this.status.classList.remove('error'));
    this.account = new AccountCorner(() => this.nameInput.value.trim());
    this.account.onSay = (text) => { this.notice.textContent = text; };
    this.account.onChange = (me) => {
      if (this.community && this.community.account !== me?.id) {
        this.community.dispose();
        this.community = undefined;
      }
      // A direct Studio visit needs the creator's look and permissions.
      // The hub starts the social feed and discovery when it becomes visible.
      if (this.selected) {
        this.feed.watch(this.account.server, me?.id, !this.root.classList.contains('hidden'));
        if (this.account.server) this.picks.use(this.account.server, me?.id);
        void this.refreshEarned();
      }
      this.friends.disabled = false;
      if (me) this.nameInput.value = me.name;
      this.guest.classList.toggle('hidden', !!me || !this.game?.online);
      void this.refreshLook();
    };
    this.account.onUploader = http => {
      if (this.studio?.root.open) this.studio.setUpload((zip, name) => void this.openMyGames(http, { zip, name }));
    };
    this.profile = new Profile(games);
    this.profile.onSignIn = () => this.account.signIn();
    this.account.onCommunity = () => void this.openCommunity();
    this.account.onProfile = () => this.openProfile();
    this.feats = h('button.home-feats.hidden', { onclick: () => this.openProfile(this.game?.current) });
    this.catalog = new WearCatalog(games, async (id) => {
      const meta = this.lookup(id) ?? (this.http ? await cosmeticGame(this.http, id) : null);
      if (meta) this.earnedGames.set(id, meta);
      return meta;
    });
    this.look = localLook();
    this.account.onLocker = () => void this.openLocker();
    this.account.onGames = () => this.account.server && void this.openMyGames(this.account.server);
    this.library.onPick = (id, publicGame) => {
      const online = this.game?.online;
      if (publicGame && online?.room && online.game === id) online.onRoom?.(false);
      else this.pick(id);
    };
    const signIn = h('button.home-guest-signin', { onclick: () => this.account.signIn() }, 'Sign in with Discord');
    this.guest = h('div.home-guest.hidden', {}, 'Guest rewards last this visit. ', signIn, ' to keep them. ', h('a.home-guest-privacy', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy'));
    const faceButton = h('button.home-face-button', { onclick: () => this.openLocker(), title: 'Your look', 'aria-label': 'Your look' }, this.face);
    this.actions = h('div.home-actions', {}, faceButton, h('label.home-name', {}, h('span', {}, 'Playing as'), this.nameInput));
    this.rooms = h('div.home-rooms');
    this.hints = h('div.home-hints');
    this.shelf = new GameShelf((id) => this.pick(id), () => this.openDirectory());
    this.online = h('button.home-online', { onclick: () => this.openDirectory('live'), 'aria-haspopup': 'dialog' });
    const create = h<'button'>('button.home-create', {
      'aria-label': 'Create a game', title: 'Create a game', 'aria-haspopup': 'dialog',
      onclick: () => void this.openStudio(),
    }, icon(Plus), h('span', {}, 'Create'));
    this.createButton = create;
    const browse = h('button.home-browse', {
      onclick: () => this.openDirectory(), 'aria-label': 'Find a game', 'aria-haspopup': 'dialog',
      'aria-keyshortcuts': '/', title: 'Find a game (/)',
    }, icon(Search), h('span', {}, 'Find a game'), h('kbd', {}, '/'));
    this.friends = h<'button'>('button.home-friends', {
      disabled: true, title: 'Friends', 'aria-label': 'Friends', onclick: () => this.account.onCommunity?.(),
    }, icon(UsersRound), h('span', {}, 'Friends'), this.friendCount);
    const top = h('header.home-top', {}, h('img.home-brand', { src: '/blockyard.svg', alt: 'Blockyard' }),
      browse, create, this.friends, this.account.root);

    this.launch = h<'button'>('button.home-launch', {
      'aria-haspopup': 'dialog', onclick: () => this.openJoin(),
    }, icon(Play), 'Play now');
    this.privateRoom = h<'button'>('button.home-room', {
      'aria-haspopup': 'dialog', onclick: () => {
        const online = this.game?.online;
        if (!online?.room) online?.onRoom?.(true);
        this.openJoin();
      },
    }, icon(LockKeyhole), 'Private room');
    const arrow = (step: number, label: string) => h('button', {
      'aria-label': label, onclick: () => {
        const i = this.games.findIndex((g) => g.id === this.selected);
        const n = this.games.length;
        const next = i < 0 ? (step < 0 ? n - 1 : 0) : (i + step + n) % n;
        this.pick(this.games[next].id);
      },
    }, icon(step < 0 ? ChevronLeft : ChevronRight));
    this.hero = h('div.home-about', {}, this.kicker, this.heading, this.tagline,
      h('div.home-buttons', {}, this.launch, this.privateRoom, this.picks.save), this.notice);
    const feature = h('section.home-hero', { 'aria-label': 'Featured game' }, this.cover, this.hero,
      h('div.home-arrows', {}, arrow(-1, 'Previous game'), arrow(1, 'Next game')));
    this.page.append(h('div.home-content', {}, top, this.invitation, h('main', {}, feature, this.shelf.root),
      h('footer.home-footer', {}, this.online, h('button', { onclick: () => this.openDirectory('community') }, 'Community games'),
        h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy'), homeScreenTip())));

    const close = h('button.home-close', { 'aria-label': 'Close', autofocus: true, onclick: () => this.join.close() }, icon(X));
    const panel = h('div.home-join-panel', {},
      h('header', {}, this.joinTitle, close), this.poster, this.actions, this.rooms, this.status,
      this.button, this.guest, this.picks.rating, this.feats, this.hints, this.report);
    this.join.append(panel);
    this.join.addEventListener('click', (e) => { if (e.target === this.join) this.join.close(); });
    this.join.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.join.close();
    });
    this.join.addEventListener('close', () => {
      if (this.join.open) return;
      this.page.inert = false;
      this.onPlayBounds?.();
    });
    this.join.addEventListener('scroll', () => this.onPlayBounds?.());
    new ResizeObserver(() => this.onPlayBounds?.()).observe(panel);
    this.root = h(
      'div.screen.title-screen.home',
      {},
      this.page,
      this.join,
      this.profile.root,
      this.library.root,
    );
    window.addEventListener('keydown', (e) => {
      if (!this.selected || e.key !== '/' || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (this.root.classList.contains('hidden') || this.profile.open || this.community?.root.open || this.locker?.open || this.mygames?.open || this.studio?.root.open || this.join.open || this.library.root.open) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      this.openDirectory();
    });
    hintGames(this.root, () => this.ready ? this.selected : null);
    parent.append(this.root);
  }

  private async openStudio(target?: string) {
    if (this.createButton.disabled) return;
    this.createButton.disabled = true;
    if (this.openingServer && !this.account.server) this.account.use(this.openingServer);
    try {
      if (!this.studio) {
        const { Studio } = await import('../studio/editor');
        this.studio = new Studio(() => this.account.signIn());
        this.root.append(this.studio.root);
      }
      const http = this.account.server;
      if (!this.root.classList.contains('hidden')) {
        this.studio.show(this.look.avatar, http && this.account.uploader
          ? (zip, name) => void this.openMyGames(http, { zip, name }) : undefined, http ?? undefined, target);
      }
    } catch {
      this.notice.textContent = 'Studio could not open. Please try again.';
    } finally {
      this.createButton.disabled = false;
    }
  }

  async startInStudio(target: string) {
    const loading = h('div.home-studio-start', { role: 'status' }, 'Opening Studio…');
    this.root.append(loading);
    this.page.inert = true;
    this.page.style.display = 'none';
    try {
      await this.openStudio(target === 'local' ? undefined : target);
      const dialog = this.studio?.root;
      if (dialog?.open) await new Promise<void>(done => dialog.addEventListener('close', () => done(), { once: true }));
    } finally {
      loading.remove();
      this.page.style.removeProperty('display');
      this.page.inert = false;
      const url = new URL(location.href);
      url.searchParams.delete('studio');
      history.replaceState(history.state, '', url);
    }
  }

  /** A static build without an attached game server still supports local
   * projects, model editing, imports and downloads. */
  local(id: string) {
    this.root.classList.add('local');
    this.feature(id);
    this.launch.replaceChildren(icon(Plus), 'Open Studio');
    this.privateRoom.hidden = this.friends.hidden = this.account.root.hidden = true;
    this.online.hidden = true;
    this.onOpeningPick = next => this.local(next);
    this.notice.textContent = 'Local Studio is available. Connect a game server to play or host a game.';
  }

  private async openCommunity(tab: 'Friends' | 'Party' = 'Friends') {
    const server = this.account.server;
    if (!server) return;
    const id = this.account.me?.id;
    if (!id) return this.account.showSignIn();
    const { CommunityPanel } = await import('./community');
    if (id !== this.account.me?.id || server !== this.account.server || this.root.classList.contains('hidden')) return;
    this.community ??= new CommunityPanel(server, id, (to) => this.visit(to), (key) => this.lookup(key)?.title ?? key);
    this.community.show(this.selected, tab);
  }

  private social(s?: SocialSummary) {
    const requests = (s?.requests ?? 0) + Number(!!s?.invitation);
    const count = requests || s?.online || 0;
    this.friendCount.hidden = !count;
    this.friendCount.textContent = count > 99 ? '99+' : String(count);
    this.friendCount.classList.toggle('waiting', !!requests);
    const hint = !s ? 'Friends' : requests ? `${requests} friend requests and invites` :
      `${s.online} friends online · ${s.playing} playing`;
    this.friends.title = hint;
    this.friends.setAttribute('aria-description', hint);
    this.invitation.hidden = !s?.invitation && !s?.party;
    this.invitation.replaceChildren();
    if (!s || this.invitation.hidden) return;
    const party = s.party;
    const title = party && !s.invitation ?
      `Your party · ${party.members}/${party.matched ? 2 : 4} · ${this.lookup(party.game)?.title ?? party.game}` :
      s.invitation + ' invited you to a party';
    this.invitation.append(icon(UsersRound), h('strong', {}, title),
      h('button', { onclick: () => void this.openCommunity('Party') }, s.invitation ? 'View invite' : 'Open party'));
  }

  private visit(to: Destination) {
    const online = this.game?.online;
    if (!online?.onVisit) return false;
    const current = Number(new URL(location.href).searchParams.get('shard')) || 1;
    if (online.game === to.game && online.room === (to.room ?? null) && (!to.shard || to.shard === current)) {
      this.openJoin();
    } else {
      this.arriving = to;
      online.onVisit(to);
    }
    return true;
  }

  private openJoin() {
    if (this.root.classList.contains('local')) return this.createButton.click();
    if (this.game?.current === '') return this.pick(this.selected);
    if (this.join.open) return;
    // A native modal would block the trusted pointer event that must reach an uploaded game's frame.
    if (document.body.classList.contains('framed')) {
      this.page.inert = true;
      this.join.show();
    } else this.join.showModal();
    this.join.scrollTop = 0;
    this.onPlayBounds?.();
    this.drawFace();
  }

  private pick(id: string) {
    this.page.scrollTop = 0;
    if (this.shelf.root.contains(document.activeElement)) this.launch.focus({ preventScroll: true });
    if (!this.game) {
      if (this.onOpeningPick) return this.onOpeningPick(id);
      this.pending = id;
      this.feature(id);
    } else if (id !== this.game.current) this.game.onPick(id);
  }

  /** Show the page for a game: it's the selected one, loading until `setReady`. */
  show(g: HomeGame) {
    const next = this.pending;
    this.pending = null;
    if (next && next !== g.current) return g.onPick(next);
    this.game = g;
    this.feature(g.current, g.title, g.quiet);
    this.actions.querySelector('.home-name')?.classList.toggle('hidden', !g.online);
    if (this.http) {
      this.account.use(this.http);
      if (this.account.loaded && !g.quiet) this.picks.use(this.http, this.account.me?.id);
      this.feed.watch(this.http, this.account.me?.id, !g.quiet);
      this.friends.disabled = !this.account.loaded;
      this.library.connected(this.http);
    }
    // Back from a game, include both achievements and any new wearable rewards.
    void this.refreshEarned();
    if (this.account.me) void this.refreshLook();
    this.guest.classList.toggle('hidden', !g.online || !this.account.loaded || !!this.account.me);
    this.renderRooms(g.online ?? null);
    this.renderHints(g);
    this.here = null;
    this.poll?.abort();
    if (g.online) this.watchCounts(g.online);
    this.renderReport(g);
    if (this.arriving) {
      const to = this.arriving;
      this.arriving = undefined;
      if (g.current === to.game && !g.quiet && g.online?.room === (to.room ?? null)) {
        this.openJoin();
        if (to.shard && to.shard !== (Number(new URL(location.href).searchParams.get('shard')) || 1))
          this.notice.textContent = 'Your friend’s room filled up. You’re in another public room.';
      }
    }
    if (!g.quiet && this.askedDirectory && g.online) {
      this.askedDirectory = false;
      // A link shared after choosing a game should open that game directly.
      const url = new URL(location.href);
      url.searchParams.delete('directory');
      history.replaceState(history.state, '', url);
      this.openDirectory('community');
    }
  }

  /** The game server's web address (online), for the directory and reports. */
  private get http(): string | null {
    return this.game?.online ? this.game.online.server.replace(/^ws/, 'http').replace(/\/+$/, '') : null;
  }

  private libraryState(): LibraryState {
    return { games: this.games, current: this.selected, players: this.players, recent: recentGames(), earned: this.earned, discovery: this.picks.data };
  }

  private openDirectory(view: 'all' | 'live' | 'community' = 'all') {
    this.library.show(this.http ?? this.account.server, this.libraryState(), view);
  }

  /** Under an uploaded game: "Report this game", which opens a line to say what's wrong. */
  private renderReport(g: HomeGame) {
    this.report.replaceChildren();
    if (!g.uploaded || !g.online) return;
    const id = g.current;
    const open = h('button.home-report-link', {}, 'Report this game') as HTMLButtonElement;
    open.onclick = () => {
      const text = h('input.mygames-id.home-report-text', { type: 'text', maxlength: '500', placeholder: 'What’s wrong with it?' }) as HTMLInputElement;
      const send = h('button.mygames-button.small', { type: 'submit' }, 'Send');
      const form = h(
        'form.home-report-form',
        {
          onsubmit: async (e: SubmitEvent) => {
            e.preventDefault();
            if (!text.value.trim() || !this.http) return;
            const r = await fetch(`${this.http}/g/${id}/report`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: text.value.trim() }) }).catch(() => null);
            const body = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
            this.report.replaceChildren(h('span.home-report-done', {}, r?.ok ? 'Thanks: the admins will look at it.' : (body?.error ?? "Couldn't send it")));
          },
        },
        text,
        send,
        h('button.mygames-button.small', { type: 'button', onclick: () => this.renderReport(g) }, 'Cancel'),
      );
      this.report.replaceChildren(form);
      text.focus();
      text.addEventListener('keydown', (e) => e.stopPropagation());
    };
    this.report.append(open);
    if (PREVIEW_ID.test(id) || !this.http) return;
    void fetch(this.http + '/g/' + id + '/remix', { signal: AbortSignal.timeout(6000) }).then(async (response) => {
      if (!response.ok) return;
      const data: { shared?: import('../remix').RemixListing; origin?: import('../remix').RemixCredit } = await response.json();
      if (!this.report.contains(open)) return;
      if (data.shared?.game === id) {
        const snapshot = data.shared.snapshot;
        this.report.prepend(h('button.home-remix', { type:'button', onclick: () => {
          const url = new URL(location.href);
          url.searchParams.set('studio','remix');
          url.searchParams.set('from',id);
          url.searchParams.set('snapshot',snapshot);
          history.replaceState(history.state,'',url);
          this.join.close();
          void this.openStudio('remix');
        } },'Remix in Studio'));
      }
      if (data.origin) this.report.append(h('span.home-credit', {}, 'Remixed from ' + data.origin.title + ' by ' + data.origin.creator));
    }).catch(() => {});
  }

  /** Ask again what the player has earned (signed in), and show it. */
  private async refreshEarned() {
    this.earned = await this.account.earned();
    if (this.game) this.renderFeats(this.game.current);
    if (this.library.open) this.library.update(this.libraryState());
  }

  /** The line under the game's name: its achievements, and how many are earned. */
  private renderFeats(id: string) {
    const g = this.games.find((x) => x.id === id);
    const { have, all } = g ? tally(g, this.earned) : { have: 0, all: 0 };
    this.feats.classList.toggle('hidden', !all);
    if (!all) return;
    this.feats.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.4 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.7V7zm10 0v2.7A2 2 0 0 0 18 8V7h-1zM6 20h12v2H6v-2z"/></svg>';
    this.feats.append(h('span', {}, this.account.me ? `${have} of ${all} achievements` : `${all} achievements to earn`));
  }

  /** What a signed-in player wears (their account's), and owns; a guest's stays as this browser has it. */
  private async refreshLook() {
    const ticket = ++this.lookRequest;
    if (!this.account.me) {
      this.owned = [];
      this.look = localLook();
      this.drawFace();
      return;
    }
    const kept = await this.account.look();
    if (!kept || ticket !== this.lookRequest) return;
    this.owned = Object.keys(kept.owned);
    this.look = { avatar: parseAvatar(kept.avatar) ?? this.look.avatar, wear: kept.wear };
    if (this.studio?.root.open) this.studio.setAvatar(this.look.avatar);
    this.drawFace();
    await this.catalog.include(this.owned);
    if (ticket !== this.lookRequest) return;
    this.locker?.updateOwned(this.owned);
    this.drawFace();
  }

  private async openMyGames(server: string, draft?: { zip: Uint8Array; name: string }) {
    const id = this.account.me?.id;
    const panel = await import('./mygames').catch(() => null);
    if (id !== this.account.me?.id || server !== this.account.server || this.root.classList.contains('hidden')) return;
    if (!panel) {
      this.notice.textContent = 'Could not load Your games. Please try again.';
      return;
    }
    if (!this.mygames) {
      this.mygames = new panel.MyGamesPanel();
      this.mygames.onOpen = (key) => this.game?.onPick(key);
      this.root.append(this.mygames.root);
    }
    this.mygames.show(server, draft);
  }

  private async openLocker() {
    const panel = await import('./locker').catch(() => null);
    if (this.root.classList.contains('hidden')) return;
    if (!panel) {
      this.notice.textContent = 'Could not load the Locker. Please try again.';
      return;
    }
    if (!this.locker) {
      this.locker = new panel.Locker(this.catalog.items, () => {
        const current = this.game && this.lookup(this.game.current);
        return current && !this.games.some((g) => g.id === current.id) ? [current, ...this.games] : this.games;
      }, (id) => this.lookup(id)?.title ?? this.earnedGames.get(id)?.title ?? id);
      this.locker.onSignIn = () => this.account.signIn();
      this.locker.onSave = (look) => void this.saveLook(look);
      this.root.append(this.locker.root);
    }
    this.join.close();
    this.locker.show(this.look, { signedIn: !!this.account.me, owned: this.owned, name: this.nameInput.value.trim() || this.account.me?.name || 'You' });
  }

  private async saveLook(look: Look) {
    const ticket = ++this.lookRequest;
    this.look = look;
    saveLocalLook(look);
    const kept = await this.account.saveLook(avatarCode(look.avatar), look.wear);
    if (ticket !== this.lookRequest) return;
    if (kept) this.look = { avatar: parseAvatar(kept.avatar) ?? look.avatar, wear: kept.wear };
    this.drawFace();
  }

  private drawFace() {
    // The portrait has its own WebGL context. Only open it for a visible
    // dialog and read the latest look after the dialog itself has painted.
    if (!this.join.open || this.faceQueued) return;
    this.faceQueued = true;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 80));
    idle(async () => {
      const portrait = this.join.open ? await import('./characterview').catch(() => null) : null;
      this.faceQueued = false;
      if (!portrait || !this.join.open || this.root.classList.contains('hidden')) return;
      const game = this.lookup(this.selected);
      const canWearHat = game?.cosmeticSlots?.includes('hat') ?? true;
      const hat = canWearHat && this.look.wear.map((id) => this.catalog.get(id)).find((c) => c?.slot === 'hat');
      this.face.width = this.face.height = 96;
      portrait.characterView().draw(this.face, avatarLook(this.look.avatar, game?.uniform), hat ? [hat] : [], { face: true });
    }, { timeout: 1000 });
  }

  /** Their avatar's code, to play in (a signed-in player's account's is used anyway). */
  avatar(): string {
    return avatarCode(this.look.avatar);
  }

  private openProfile(game?: string) {
    this.join.close();
    this.profile.show(this.account.me, this.earned, game);
    void this.refreshEarned().then(() => this.profile.open && this.profile.show(this.account.me, this.earned, game));
  }

  /** Picked another game: show it chosen at once, while the switch happens behind. */
  select(id: string, title?: string, quiet = false) {
    this.poll?.abort();
    this.game = null;
    this.feature(this.pending ?? id, this.pending ? undefined : title, quiet);
    this.rooms.replaceChildren();
    this.hints.replaceChildren();
    this.report.replaceChildren();
  }

  /** The game on show, loading: its name, pitch, colour and cover, and its card picked on the shelf. */
  private feature(id: string, title?: string, quiet = false) {
    if (!this.selected) this.shelf.listGames(this.games);
    const changed = this.selected !== id;
    const switching = changed && !!this.selected;
    this.selected = id;
    this.picks.select(id);
    const entry = this.lookup(id);
    this.title = entry?.title ?? title ?? 'the game';
    this.root.style.setProperty('--game', entry?.accent ?? '#7fd46b');
    this.privateRoom.hidden = !entry?.instances;
    this.privateRoom.disabled = !this.game?.online?.onRoom;
    this.notice.textContent = '';
    if (changed) this.join.close();
    if (!quiet) this.root.classList.remove('hidden');
    this.root.classList.remove('ready');
    if (changed && !quiet && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Restart the entrance without forcing layout of the whole library.
      this.hero.animate([{ opacity: 0.55, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 220, easing: 'ease-out',
      });
    }
    this.ready = false;
    // On a switch, show the picture the player just clicked. Leave bandwidth
    // for the new game before requesting a larger copy. A room welcome may
    // feature the same game again while it's still loading.
    const full = entry?.cover;
    const image = full && (switching || (!changed && this.upgradeCover)) ? cardSource(full) : full;
    this.upgradeCover = full && image !== full ? full : '';
    this.poster.hidden = !image;
    this.poster.style.backgroundImage = this.cover.style.backgroundImage = image ? `url("${image}")` : '';
    this.heading.textContent = this.joinTitle.textContent = this.title;
    this.tagline.textContent = entry?.tagline ?? '';
    this.renderFeats(id);
    this.kicker.textContent = entry ? genres(entry) : 'Community game';
    this.status.replaceChildren();
    this.status.classList.remove('error');
    this.shelf.select(this.selected);
    this.loading(`Loading ${this.title}…`);
  }

  /** More games on the shelf, after the others (uploaded ones the server lists). */
  private addGames(more: GameMeta[]) {
    this.games.push(...more);
    // What may be worn and the games' names include theirs (the same map the locker has).
    this.catalog.add(more);
    this.shelf.listGames(this.games);
    this.shelf.mark(this.picks.data.saved);
  }

  /**
   * The choice of room, under Play: in the public game, a game of one's own instead; in one's
   * own, its invite link and the way back.
   */
  private renderRooms(online: OnlineOptions | null) {
    this.rooms.replaceChildren();
    this.privateRoom.hidden = !online?.onRoom;
    if (!online?.onRoom) return;
    const onRoom = online.onRoom;
    if (!online.room) {
      this.rooms.append(h('button.home-alt', { onclick: () => onRoom(true) }, icon(LockKeyhole), 'Start a private room'));
      return;
    }
    this.kicker.textContent = 'Private room';
    const copy = h('button.home-alt', {}, 'Copy invite link') as HTMLButtonElement;
    copy.onclick = () => copyInvite((text) => {
      copy.textContent = text;
      window.setTimeout(() => (copy.textContent = 'Copy invite link'), 2000);
    });
    this.rooms.append(copy, h('button.home-alt', { onclick: () => onRoom(false) }, 'Go public'));
  }

  /** The controls in a line: the first few, and the rest on asking. */
  private renderHints(g: HomeGame) {
    const keys = keyHints(g);
    const shown = hintChips(keys.slice(0, HINTS));
    const rest = hintChips(keys.slice(HINTS));
    for (const r of rest) r.classList.add('extra');
    const more = rest.length
      ? h('button.home-more', {
          onclick: () => {
            const open = this.hints.classList.toggle('open');
            more!.textContent = open ? 'Fewer' : `+${rest.length} more`;
          },
        }, `+${rest.length} more`)
      : null;
    this.hints.classList.remove('open');
    this.hints.replaceChildren(
      h('div.hint-line.keys-only', {}, ...shown, ...rest, more),
      h('div.hint-line.pad-only', {}, ...hintChips(g.pad ?? [])),
      h('div.hint-line.touch-only', {}, ...hintChips((g.touch ?? []).slice(0, 3))),
    );
  }

  /**
   * Play (the button, or Enter in the name box): signed in with a new name typed, that's saved
   * first (and if it can't be, why not is said instead).
   */
  /** Press Play (an uploaded game's frame took the click on the button: ui/frame-host.ts). */
  press() {
    void this.play();
  }

  get guestPlay() {
    return this.account.loaded && !this.account.me && this.game && !this.game.uploaded ? this.button : undefined;
  }

  /** Where the Play button is, while it may be pressed and the page is up (null: not now). */
  playRect(): DOMRect | null {
    if (!this.join.open || !this.ready || this.button.disabled || this.root.classList.contains('hidden')) return null;
    const r = this.button.getBoundingClientRect();
    return r.width ? r : null;
  }

  private async play() {
    if (!this.ready || !this.game || !this.join.open) return;
    const game = this.game;
    const me = this.account.me;
    const typed = this.nameInput.value.trim();
    if (me && typed && typed !== me.name) {
      try {
        this.nameInput.value = await this.account.rename(typed);
      } catch (err) {
        if (game !== this.game) return;
        this.status.classList.add('error');
        this.setStatus(err instanceof Error ? err.message : String(err));
        this.nameInput.focus();
        return;
      }
    }
    if (game === this.game && !this.library.root.open) game.onPlay();
  }

  /** Who's in the room on show (a room of a player's own). */
  present(names: string[]) {
    if (!this.game) return;
    const here = names.join(', ');
    if (here === this.here) return;
    this.here = here;
    this.setStatus(names.length ? `Here now · ${here}` : 'Invite friends with your room link.', names.length > 0);
  }

  private setStatus(text: string, live = false) {
    this.status.replaceChildren(...(live ? [h('span.live-dot')] : []), text);
  }

  private loading(text: string) {
    this.button.disabled = true;
    this.fill.style.width = '0%';
    this.label.textContent = text;
  }

  /** How many are playing each game (online), kept fresh while the page is up. */
  private watchCounts(online: OnlineOptions) {
    const http = online.server.replace(/^ws/, 'http').replace(/\/+$/, '');
    this.poll = new AbortController();
    const { signal } = this.poll;
    const load = async () => {
      let counts: Map<string, number> | null = null;
      try {
        const r = await fetch(`${http}/games`, { signal });
        if (!r.ok) throw new Error();
        const { games } = await r.json() as { games: { id: string; players: number; packaged?: PackageEntry }[] };
        if (signal.aborted) return;
        // Uploaded games the server lists join the shelf and the catalog together.
        const fresh = games.flatMap((g) => g.packaged && !this.games.some((x) => x.id === g.id) ? [g.packaged] : []);
        if (fresh.length) {
          this.addGames(fresh.map((e) => ({ ...e.meta, id: e.id })));
          this.onListed?.(fresh);
        }
        counts = new Map(games.map((g) => [g.id, g.players]));
      } catch {
        if (signal.aborted) return;
      }
      this.players = counts;
      if (this.library.open) this.library.update(this.libraryState());
      this.shelf.update(counts);
      const total = counts ? [...counts.values()].reduce((sum, n) => sum + n, 0) : 0;
      this.online.replaceChildren(...(total ? [h('span.live-dot'), `${total} playing now`] : []));
      // In a private room, `present` says who's in it. Leave errors in place too.
      if (!online.room && !this.status.classList.contains('error')) {
        const here = counts?.get(online.game);
        this.setStatus(here === undefined ? '' : here ? `${here} ${here === 1 ? 'player' : 'players'} in this game now` : 'Be the first to play', !!here);
      }
      timer = window.setTimeout(load, 5000);
    };
    let timer: number;
    signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
    void load();
  }

  private makeName(): HTMLInputElement {
    let saved = '';
    try {
      saved = localStorage.getItem('voxel.name') ?? '';
    } catch {
      // no storage: no remembered name
    }
    return h('input.home-name-input', { type: 'text', maxlength: '20', placeholder: 'Pick a name', value: saved, spellcheck: false, autocomplete: 'nickname' }) as HTMLInputElement;
  }

  /** The name typed (remembered for next time), online. */
  name(): string {
    const n = this.nameInput.value.trim().slice(0, 20) || 'Player';
    try {
      localStorage.setItem('voxel.name', n);
    } catch {
      // not remembered
    }
    return n;
  }

  progress(fraction: number, text: string) {
    if (this.ready || this.pending) return;
    this.fill.style.width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
    this.label.textContent = text;
  }

  setReady() {
    if (!this.game || this.ready) return;
    this.ready = true;
    this.button.disabled = false;
    this.fill.style.width = '100%';
    this.label.textContent = 'Play';
    this.root.classList.add('ready');
    if (this.upgradeCover) {
      // Keep the preview underneath while the larger cover downloads.
      this.poster.style.backgroundImage = this.cover.style.backgroundImage =
        `url("${this.upgradeCover}"), ${this.cover.style.backgroundImage}`;
      this.upgradeCover = '';
    }
    this.drawFace();
  }

  /** The game couldn't start (say, its server is down): say so; another can still be picked. */
  failed(text: string, onPick: (id: string) => void) {
    if (this.pending) {
      const next = this.pending;
      this.pending = null;
      return onPick(next);
    }
    // Any game may be picked again, this one included (its public game).
    this.ready = false;
    this.button.disabled = true;
    this.root.classList.remove('ready');
    this.game = { current: '', onPlay: () => {}, onPick };
    this.root.classList.remove('hidden');
    this.join.close();
    this.privateRoom.hidden = true;
    this.notice.textContent = text + ' Select Play now to retry.';
    this.label.textContent = `Couldn't load ${this.title}`;
    this.status.classList.add('error');
    this.setStatus(text);
  }

  /**
   * The game's full (or the server's busy, or out of reach): say so, counting down to trying
   * again. Resolves with a game picked meanwhile (this one too: at once), else null when it's time.
   */
  busy(text: string, seconds: number): Promise<string | null> {
    if (this.pending) {
      const next = this.pending;
      this.pending = null;
      return Promise.resolve(next);
    }
    this.status.classList.remove('error');
    this.root.classList.remove('hidden');
    this.privateRoom.hidden = true;
    this.loading(`Waiting for ${this.title}…`);
    const said = text.replace(/[.\s]+$/, '');
    return new Promise((done) => {
      let left = seconds;
      const tick = () => {
        this.notice.textContent = `${said}. Retrying in ${left} s.`;
        this.setStatus(this.notice.textContent);
      };
      tick();
      const timer = window.setInterval(() => {
        if (--left > 0) return tick();
        window.clearInterval(timer);
        this.game = null;
        done(null);
      }, 1000);
      this.game = {
        current: '',
        onPlay: () => {},
        onPick: (id) => {
          window.clearInterval(timer);
          this.game = null;
          done(id);
        },
      };
    });
  }

  /** Playing: the page fades away (it comes back with `show`). */
  hide() {
    this.poll?.abort();
    this.feed.watch(this.account.server, this.account.me?.id, false);
    this.picks.played();
    this.library.close();
    this.join.close();
    this.root.classList.add('hidden');
    if (this.game?.current && !PREVIEW_ID.test(this.game.current)) notePlayed(this.game.current);
  }
}

/** The page's address for an invite link (an uploaded game's sandboxed frame asks the page around it). */
export const invite = { address: async (): Promise<string> => location.href };

/**
 * Copy the link to the game on show for a friend: to this room (and copy of the public game), or
 * to another of its rooms (`room`: a code, or null for the public game). The link, and whether it
 * reached the clipboard.
 */
export async function copyRoomLink(room?: string | null): Promise<{ link: string; copied: boolean }> {
  const link = new URL(await invite.address());
  for (const p of ['server', 'name', 'seed']) link.searchParams.delete(p);
  if (room !== undefined) {
    link.searchParams.delete('shard');
    if (room) link.searchParams.set('room', room);
    else link.searchParams.delete('room');
  }
  const copied = (await navigator.clipboard?.writeText(link.href).then(
    () => true,
    () => false,
  )) ?? false;
  return { link: link.href, copied };
}

/** Copy the link to this game (and room) for a friend: `said` gets what to show on the button. */
export async function copyInvite(said: (text: string) => void) {
  const { link, copied } = await copyRoomLink();
  said(copied ? 'Link copied' : link);
}

/** A guest's look, as this browser keeps it (their first: one of the ready-made people, kept). */
function localLook(): Look {
  try {
    const kept = JSON.parse(localStorage.getItem('voxel.look') ?? 'null') as { avatar?: string } | null;
    const avatar = parseAvatar(kept?.avatar);
    if (avatar) return { avatar, wear: [] };
  } catch {
    // (A fresh one.)
  }
  const look = { avatar: presetAvatar(), wear: [] };
  saveLocalLook(look);
  return look;
}

function saveLocalLook(look: Look) {
  try {
    localStorage.setItem('voxel.look', JSON.stringify({ avatar: avatarCode(look.avatar) }));
  } catch {
    // not kept
  }
}

/**
 * On an iPhone in Safari (which can't put a page full screen): a line saying the game plays full
 * screen from the home screen (Share, then Add to Home Screen: the site's manifest opens it with
 * no bars). Nothing elsewhere, or once it's been opened from there.
 */
function homeScreenTip(): HTMLElement | null {
  const nav = navigator as Navigator & { standalone?: boolean };
  const iphone = /iPhone|iPod/.test(navigator.userAgent);
  const installed = nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches);
  return iphone && !installed ? h('div.home-tip', {}, 'Full screen on an iPhone: Share, then Add to Home Screen, and play from there.') : null;
}
