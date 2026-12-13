import { h } from './dom';
import type { CommunityState, Destination, Friend, Person } from '../community';
import { avatarLook } from '../avatar';
import { characterView } from './characterview';
import type { SceneObject } from '../api/scene';
import { PartyVoice } from './party-voice';
import './community.css';

const text = (label: string) => h('p', {}, label);
const row = (...nodes: HTMLElement[]) => h('div.club-row', {}, ...nodes);
const btn = (label: string, onclick: () => void, main = false) =>
  h<'button'>('button' + (main ? '.primary' : ''), { type: 'button', onclick }, label);
const heading = (label: string) => h('h3', {}, label);
const field = (label: string) => h<'input'>('input', { placeholder: label, 'aria-label': label, maxLength: 50 });
const select = (label: string, items: string[]) =>
  h<'select'>('select', { 'aria-label': label }, ...items.map((v) => h('option', { value: v }, v)));

export class CommunityPanel {
  readonly root = h<'dialog'>('dialog.club', { 'aria-label': 'Community' });
  private body = h('div.club-body');
  private note = h('p.club-note', { role: 'status' });
  private tabs = h('div.club-tabs');
  private state?: CommunityState;
  private tab = 'Friends';
  private game = '';
  private voice?: PartyVoice;
  private timer?: number;
  private pending = false;
  private portraits = new Map<string, HTMLCanvasElement>();
  private painter = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) {
      const node = entry.target as HTMLCanvasElement;
      this.painter.unobserve(node);
      if (!this.root.open || !node.isConnected) continue;
      characterView().draw(node, avatarLook(node.dataset.avatar), [], { face: true, yaw: -.22 });
      node.dataset.drawn = 'true';
    }
  }, { root: this.root });
  private changed = false;
  refreshSoon() {
    if (!this.root.open) return;
    this.changed = true;
    if (this.pending) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.tab === 'Sell' || this.root.querySelector('input:not(:placeholder-shown), details[open]') ||
        (this.root.contains(document.activeElement) && document.activeElement?.matches('input,select'))) {
        this.note.textContent = 'Community updated. Refresh when you finish editing.';
        return;
      }
      this.run('view');
    }, 250);
  }
  constructor(private http: string, readonly account: string, private visit: (to: Destination) => boolean,
    private title: (id: string) => string) {
    this.root.append(
      h(
        'header',
        {},
        h('h2', {}, 'Community'),
        btn('Close', () => this.root.close()),
      ),
      this.tabs,
      this.note,
      this.body,
    );
    this.root.onclose = () => {
      this.painter.disconnect();
      clearTimeout(this.timer);
    };
    document.body.append(this.root);
  }
  dispose() {
    this.voice?.stop();
    this.painter.disconnect();
    this.portraits.clear();
    this.root.close();
    this.root.remove();
  }

  private portrait(p: Friend) {
    const key = p.avatar ?? '';
    let canvas = this.portraits.get(key);
    if (canvas?.isConnected) canvas = undefined;
    if (!canvas) {
      canvas = h<'canvas'>('canvas', { width: 88, height: 88, 'data-avatar': key, 'aria-hidden': 'true' });
      if (this.portraits.size >= 48) this.portraits.delete(this.portraits.keys().next().value!);
      this.portraits.set(key, canvas);
    }
    if (!canvas.dataset.drawn) this.painter.observe(canvas);
    return h('div.club-portrait' + (p.online ? '.online' : ''), {}, canvas);
  }
  private request = async <T>(action: string, fields: object = {}): Promise<T> => {
    const r = await fetch(this.http + '/community', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...fields }),
      signal: AbortSignal.timeout(9000),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || 'Please try again.');
    return result;
  };
  show(game: string, tab: 'Friends' | 'Party') {
    this.game = game;
    this.tab = tab;
    this.body.replaceChildren();
    this.tabs.replaceChildren();
    this.root.showModal();
    this.run('view');
  }
  private async join(game: string, friend?: string) {
    if (this.pending) return;
    this.pending = true;
    try {
      const to = await this.request<Destination>(friend ? 'follow' : 'visit', { game, target: friend });
      if (!this.root.open) return;
      if (!this.visit(to)) throw Error('The game is still connecting. Try again in a moment.');
      this.root.close();
    } catch (err) {
      this.issue(err);
    } finally {
      this.pending = false;
      if (this.changed) this.refreshSoon();
    }
  }
  private issue = (error: unknown) => {
    this.note.textContent = error instanceof Error ? error.message : String(error);
  };
  private run(action: string, fields: object = {}) {
    if (this.pending) return;
    this.pending = true;
    this.changed = false;
    this.note.textContent = '';
    clearTimeout(this.timer);
    void this.request<CommunityState>(action, fields)
      .then((s) => {
        if (this.account !== s.self.id) throw Error('Your sign-in changed. Refresh this page.');
        if (this.state?.party?.code !== s.party?.code) this.voice?.stop();
        this.state = s;
        if (action === 'invite') this.note.textContent = 'Invitation sent.';
        this.voice ??= new PartyVoice(this.request, s.self.id, (issue) => {
          if (issue) this.issue(issue);
          if (this.root.open) this.render();
        });
        this.render();
      })
      .catch(this.issue)
      .finally(() => {
        this.pending = false;
        if (this.changed) this.refreshSoon();
        else if (this.root.open && this.state?.queue) this.timer = window.setTimeout(() => this.run('view'), 2500);
      });
  }
  private render() {
    const s = this.state!;
    this.tabs.replaceChildren(
      ...['Friends', 'Party', 'Market', 'Sell'].map((t) =>
        btn(
          t,
          () => {
            this.tab = t;
            this.note.textContent = '';
            this.render();
          },
          this.tab === t,
        ),
      ),
      btn('Refresh', () => this.run('view')),
    );
    const body = this.body;
    this.painter.disconnect();
    body.replaceChildren();
    const user = (p: Person, ...controls: HTMLElement[]) => row(h('strong', {}, p.name), ...controls);
    const act = (label: string, command: string, p: Person) => btn(label, () => this.run(command, { target: p.name }));
    const profile = (target: string) =>
      void this.request<Person & { achievements: number; wear: string[] }>('profile', { target })
        .then((p) => {
          this.note.textContent = p.name + ' · ' + p.achievements + ' achievements · ' + (p.wear.join(', ') || 'No cosmetics equipped');
        })
        .catch(this.issue);
    if (this.tab === 'Friends') {
      const name = field('Exact player name');
      body.append(
        heading('Find friends'),
        row(
          name,
          btn('View profile', () => profile(name.value.trim())),
          btn('Add friend', () => this.run('friend', { target: name.value.trim() }), true),
        ),
      );
      if (s.invited) this.invitation(s);
      if (s.incoming.length) body.append(heading('Requests'));
      for (const p of s.incoming) body.append(user(p, act('Accept', 'friend', p), act('Decline', 'remove', p), act('Block', 'block', p)));
      for (const p of s.outgoing) body.append(user(p, act('Cancel request', 'remove', p)));
      body.append(heading(`Friends · ${s.friends.filter((p) => p.online).length} online · ${s.friends.length} total`));
      if (!s.friends.length) body.append(text('Find a player by name to send a request. Friends can invite each other to parties.'));
      for (const p of s.friends) {
        const playing = p.playing;
        const where = playing?.title ?? (p.online ? 'In the hub' : 'Activity unavailable');
        const details = h('div.club-who', {}, h('strong', {}, p.name), h('small', {}, where));
        const manage = h('details.club-manage', {}, h('summary', { 'aria-label': 'Manage ' + p.name }, '•••'),
          row(btn('Profile', () => profile(p.name)), act('Remove', 'remove', p), act('Block', 'block', p)));
        const controls: HTMLElement[] = [];
        if (playing) controls.push(playing.available ? btn('Join game', () => void this.join(playing.game, p.id), true) : text('Unavailable'));
        else if (s.party?.leader === s.self.id && !s.party.matched && !s.party.members.some((m) => m.id === p.id))
          controls.push(act('Invite', 'invite', p));
        body.append(h('div.club-friend', {}, this.portrait(p), details, ...controls, manage));
      }
      body.append(heading('Your visibility'),
        h('div.club-setting', {},
          text(s.sharing ? 'Friends can see you in the hub and join your public games. Private rooms stay hidden.' :
            'Friends can’t see when you’re online or playing.'),
          btn(s.sharing ? 'Hide activity' : 'Share activity', () => this.run('activity', { enabled: !s.sharing }))),
        h('div.club-setting', {},
          text(s.public ? 'Signed-in players can see your achievement count and outfit.' : 'Only friends can see your stats and outfit here.'),
          btn(s.public ? 'Make profile private' : 'Share profile', () => this.run('visibility', { enabled: !s.public }))));
      for (const p of s.blocked) body.append(user(p, act('Unblock', 'unblock', p)));
    } else if (this.tab === 'Party') {
      if (s.invited) this.invitation(s);
      if (!s.party) {
        if (s.queue)
          body.append(
            row(
              text('Searching for one minute in ' + s.queue + '…'),
              btn('Cancel', () => this.run('cancel')),
            ),
          );
        else if (!s.rooms.length) body.append(text('No games with private rooms are available here.'));
        else {
          const game = select('Party game', s.rooms);
          for (const option of game.options) option.text = this.title(option.value);
          if (s.rooms.includes(this.game)) game.value = this.game;
          game.onchange = () => {
            this.game = game.value;
          };
          body.append(
            heading('Choose a game'),
            text('Make a private room for up to four friends, or find one other player for a match.'),
            row(
              game,
              btn('Create party', () => this.run('party', { game: game.value }), true),
              btn('Find match', () => this.run('match', { game: game.value })),
            ),
          );
        }
      } else {
        const party = s.party;
        body.append(
          heading(this.title(party.game) + ' · ' + party.members.length + (party.matched ? '/2' : '/4')),
          row(
            btn('Join room', () => void this.join(party.game), true),
            btn('Leave party', () => this.run('leave')),
          ),
        );
        for (const p of party.members) body.append(user(p, text(p.id === party.leader ? 'Leader' : 'Member')));
        if (!party.matched) {
          if (party.leader === s.self.id) {
            const options = s.rooms.filter((game) => game !== party.game);
            if (options.length) {
              const next = select('Next game', options);
              for (const option of next.options) option.text = this.title(option.value);
              if (options.includes(this.game)) next.value = this.game;
              body.append(heading('Next game'), text('Keep your party together. Everyone can join the new room when ready. Pending invites will expire.'),
                row(next, btn('Change game', () => this.run('move', { game: next.value }))));
            }
            if (party.members.length < 4) {
              for (const p of s.friends.filter((p) => !party.members.some((m) => m.id === p.id)))
                body.append(user(p, act('Invite', 'invite', p)));
            }
          }
          body.append(
            heading('Party voice'),
            text(
              'Talk to friends who join voice. They and the server’s optional relay can see your network address. Keep this tab open while you play.',
            ),
            btn(
              this.voice?.active ? 'Leave voice' : 'Join voice',
              () => {
                if (this.voice?.active) this.voice.stop();
                else void this.voice?.start().catch(this.issue);
              },
              true,
            ),
          );
        }
      }
    } else if (this.tab === 'Market') {
      body.append(
        heading(s.credits + ' credits · ' + s.earnings + ' earned'),
        btn('Asset marketplace', async () => {
          const { openMarket } = await import('../studio/market');
          if (this.root.open) openMarket(this.http, { close: () => this.refreshSoon() });
        }),
        text('Virtual credits stay in Blockyard. New accounts start with 100. Purchases are final.'),
      );
      if (!s.market.length) body.append(text('No products available yet.'));
      for (const item of s.market) {
        const buy = btn('Buy · ' + item.price, () => {
          if (confirm('Spend ' + item.price + ' credits on ' + item.title + ' from ' + item.game + '?'))
            this.run('buy', { target: item.id, price: item.price });
        });
        body.append(
          row(
            h('strong', {}, item.title),
            text(item.game + ' · ' + item.kind),
            item.seller === s.self.id ? btn('Delist', () => this.run('delist', { target: item.id })) : item.owned ? text('Owned') : buy,
          ),
        );
      }
      if (s.receipts.length) body.append(heading('Purchases'));
      for (const r of s.receipts) {
        const receipt = row(text(r.item + ' · ' + r.price + ' credits'));
        if (r.download) receipt.append(btn('Download scene', () => void this.download(r.item).catch(this.issue)));
        body.append(receipt);
      }
    } else {
      body.append(
        heading('Creator shop'),
        text(
          'Sell a cosmetic, game pass, scene pack or admission to an approved game. All credits go to the seller. Credits have no cash value.',
        ),
      );
      if (!s.games.length) {
        body.append(text('An approved game you own will appear here.'));
        return;
      }
      const game = select(
          'Game',
          s.games.map((g) => g.id),
        ),
        kind = select('Product', ['pass', 'cosmetic', 'asset', 'experience']);
      const title = field('Display name'),
        sku = field('Item key'),
        price = field('Price in credits');
      price.type = 'number';
      price.min = '1';
      price.max = '1000';
      const file = h<'input'>('input', { type: 'file', accept: '.zip', 'aria-label': 'Scene ZIP' });
      const detail = h('div');
      const update = () => {
        sku.hidden = kind.value === 'experience';
        file.hidden = kind.value !== 'asset';
        detail.textContent =
          kind.value === 'cosmetic'
            ? 'Available cosmetic keys · ' + s.games.find((g) => g.id === game.value)?.cosmetics.join(', ')
            : kind.value === 'pass'
              ? 'Read the item key in player.account.passes.'
              : kind.value === 'asset'
                ? 'Choose a Studio ZIP with up to 32 objects. Buyers receive the objects only.'
                : 'Players need admission to start this game. Delist to make it free again.';
      };
      game.onchange = kind.onchange = update;
      update();
      body.append(
        row(game, kind),
        detail,
        row(title, sku, price),
        file,
        btn(
          'List product',
          () => {
            const data = {
              kind: kind.value,
              game: game.value,
              title: title.value,
              sku: sku.hidden ? undefined : sku.value,
              price: price.valueAsNumber,
            };
            if (!confirm('List ' + data.title + ' at ' + data.price + ' credits for ' + data.game + '?')) return;
            if (kind.value !== 'asset') return this.run('list', data);
            const source = file.files?.[0];
            if (!source || source.size > 4 * 1024 * 1024) return this.issue('Choose a Studio ZIP up to 4 MB.');
            void import('../studio/project')
              .then(async ({ readArchive }) =>
                this.run('list', { ...data, pieces: (await readArchive(new Uint8Array(await source.arrayBuffer()))).scene }),
              )
              .catch(this.issue);
          },
          true,
        ),
      );
    }
  }
  private async download(item: string) {
    const { pieces } = await this.request<{ pieces: SceneObject[] }>('download', { target: item });
    const { archive, starter } = await import('../studio/project');
    const bytes = await archive({ ...starter('hunt'), scene: pieces });
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
    h<'a'>('a', { href: url, download: item.replaceAll(':', '-') + '.zip' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  private invitation(s: CommunityState) {
    this.body.append(
      row(
          text(s.invited!.from.name + ' invited you to ' + this.title(s.invited!.game)),
        btn(
          'Join party',
          () => {
            this.tab = 'Party';
            this.run('join');
          },
          true,
        ),
        btn('Decline', () => this.run('decline')),
      ),
    );
  }
}
