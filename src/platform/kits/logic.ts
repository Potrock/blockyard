import {
  readLogic,
  choiceWidget,
  counterWidget,
  counterData,
  type GameContext,
  type Player,
  type Prop,
  type Entity,
  type SceneObject,
  type Counter,
  type LogicGraph,
  type LogicNode,
} from '@platform';

interface LogicScene {
  prop: (id: string) => Prop | undefined;
  actor: (id: string) => Entity | undefined;
  open: (channel: number, seconds: number) => void;
  controller?: (id: string) => { listen: (p: Player, seconds?: number) => void; gesture?: (clip:'wave')=>void } | undefined;
}
interface Local {
  held?: { left?: string; right?: string };
  refreshHands?: number;
  hint?: string;
  nextTalk?: number;
  values: Map<string, number>;
  inside: Set<string>;
  fired: Set<string>;
  pending: Set<string>;
  waiting: { event: string; id: string }[];
  choice?: { node: Extract<LogicNode, { type: 'choice' }>; token: string; event: string };
  last: number[];
}
const dialogue = 'studioChoice';
const storeKey = (key: string) => 'studio:' + key;

/** Run the validated visual rules on the host. Each event follows a single path.
 * Only an active choice and its current token can resume a player's sequence. */
export function wireLogic(game: GameContext, scene: LogicScene, objects: readonly SceneObject[], source: LogicGraph) {
  const { nodes, panels = [] } = readLogic(source, objects);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const starts = nodes.filter((n) => n.type === 'start');
  const hasProps = nodes.some((n) => n.type === 'carry' || n.type === 'stow');
  const enters = nodes.filter((n): n is Extract<LogicNode, { type: 'enter' }> => n.type === 'enter');
  const pickups = nodes.filter((n) => n.type === 'collect');
  const talks = nodes.filter((n): n is Extract<LogicNode, { type: 'talk' }> => n.type === 'talk' && !!n.next);
  const targets = new Map(objects.map((o) => [o.id, o]));
  // The first slot reuses its Player object. The store handle is fresh on
  // every join, even for the same account. Key transient state by visit.
  // No playerLeave listener is retained across round restarts.
  const visits = new WeakMap<Player['store'], Local>();
  const team = new Map<string, number>();
  const round = game.clock.total.toString(36);
  let serial = 0;
  const readValue = (p: Player, c: Counter) => {
    const key = storeKey(c.key);
    const store = c.scope === 'team' ? team : c.scope === 'world' ? game.store : c.scope === 'profile' ? p.store : visits.get(p.store)!.values;
    const data = store.get(key);
    return typeof data === 'number' && Number.isSafeInteger(data) ? data : 0;
  };
  const update = (p: Player, local: Local) => {
    panels.forEach((panel, i) => {
      const value = readValue(p, panel);
      if (local.last[i] === value) return;
      local.last[i] = value;
      p.hud.widget('studioCounter' + i, counterData(panel, value));
    });
  };
  panels.forEach((panel, i) => game.hud.define('studioCounter' + i, counterWidget(panel)));
  const answer = (p: Player, token: string, yes: boolean) => {
    const local = visits.get(p.store);
    if (!local?.choice || local.choice.token !== token || !p.alive) return;
    const { event, node } = local.choice;
    local.choice = undefined;
    p.hud.widgetHandle(dialogue).remove();
    run(p, local, event, yes ? node.next : node.otherwise);
  };
  if (nodes.some((n) => n.type === 'choice'))
    game.hud.define(dialogue, {
      ...choiceWidget,
      actions: { yes: (p, id) => answer(p, id, true), no: (p, id) => answer(p, id, false) },
      onClose: (p) => {
        const local = visits.get(p.store);
        if (local?.choice) {
          local.pending.delete(local.choice.event);
          local.choice = undefined;
        }
      },
    });
  const resolve = (id: string) => scene.actor(id) ?? scene.prop(id);
  const position = (id: string) => resolve(id)?.position ?? targets.get(id)!;

  // Both hands carry a single ID. Starting another action on either side
  // replaces it and stowing either side puts the whole prop away.
  function releaseOther(p: Player, local: Local, hand: 'left' | 'right', needsBoth = false) {
    const other = hand === 'left' ? 'right' : 'left';
    if (!local.held?.[other]) return;
    const current = byId.get(local.held[other]);
    if (needsBoth || (current?.type === 'carry' && current.prop.mount === 'both')) {
      delete local.held[other];
      p.setHandProp(other, null);
      local.refreshHands = 0;
    }
  }

  function run(p: Player, local: Local, event: string, start?: string) {
    let id = start;
    // readLogic rejects cycles. Keep a hard bound even if a caller changes the source graph later.
    for (let i = 0; id && i < nodes.length; i++) {
      const n: LogicNode = byId.get(id)!;
      id = n.next;
      switch (n.type) {
        case 'choice': {
          // Each pending event owns at most one question, so the queue is bounded by the event count.
          if (local.choice) {
            local.waiting.push({ event, id: n.id });
            return;
          }
          const token = round + '-' + (++serial).toString(36);
          local.choice = { node: n, token, event };
          p.hud.widget(dialogue, { id: token, title: n.title, text: n.text, yes: n.yes, no: n.no });
          return;
        }
        case 'delay': {
          const resume = id;
          game.clock.after(n.seconds, () => {
            if (visits.get(p.store) !== local || !game.players.includes(p) || !p.alive) {
              local.pending.delete(event);
              return;
            }
            run(p, local, event, resume);
          });
          return;
        }
        case 'check':
          if (readValue(p, n) < n.value) id = n.otherwise;
          break;
        case 'add':
        case 'set': {
          const v = n.type === 'add' ? readValue(p, n) + n.value : n.value;
          const target = n.scope === 'team' ? team : n.scope === 'world' ? game.store : n.scope === 'profile' ? p.store : local.values;
          target.set(storeKey(n.key), Math.max(-999999999, Math.min(999999999, v)));
          break;
        }
        case 'toast':
          p.hud.toast(n.text);
          break;
        case 'banner':
          p.hud.banner(n.title, n.text);
          break;
        case 'sound':
          game.audio.play(n.sound, { at: p.position, volume: 0.72 });
          break;
        case 'celebrate':
          game.fx.fireworks({ ...p.position, y: p.position.y + 2.5 }, 2);
          break;
        case 'award':
          if (!p.achieved('finish')) p.achieve('finish');
          break;
        case 'hide':
        case 'show': {
          const prop = scene.prop(n.object);
          if (prop) game.clients.setPropVisible(p, prop, n.type === 'show');
          break;
        }
        case 'open':
          scene.open(n.channel, n.seconds);
          break;
        case 'wave': {
          const controller=scene.controller?.(n.object);
          if(controller?.gesture) controller.gesture('wave');
          else scene.actor(n.object)?.animate('wave', { layer: 'upper' });
          break;
        }
        case 'mark':
          p.hud.marker('studioTarget', resolve(n.object) ?? position(n.object), {
            label: n.text,
            shape: 'diamond',
            color: '#ffd36d',
            offset: { x: 0, y: 2.1, z: 0 },
            edge: true,
          });
          break;
        case 'clear':
          p.hud.marker('studioTarget', null);
          break;
        case 'carry':
          if (local.held?.[n.prop.hand] !== n.id) {
            releaseOther(p, local, n.prop.hand, n.prop.mount === 'both');
            (local.held ??= {})[n.prop.hand] = n.id;
            p.setHandProp(n.prop.hand, n.share ? n.id : null);
            local.refreshHands = 0;
          }
          break;
        case 'stow':
          releaseOther(p, local, n.hand);
          if (local.held?.[n.hand]) {
            delete local.held[n.hand];
            p.setHandProp(n.hand, null);
            local.refreshHands = 0;
          }
          break;
        case 'warp': {
          const { x, y, z } = targets.get(n.object)!;
          p.teleport({ x, y: y + 0.1, z });
          break;
        }
      }
    }
    local.pending.delete(event);
  }
  function fire(p: Player, local: Local, n: LogicNode) {
    if (local.pending.has(n.id) || !n.next) return;
    local.pending.add(n.id);
    run(p, local, n.id, n.next);
  }
  function initialize(p: Player) {
    let local = visits.get(p.store);
    if (!local) {
      local = { values: new Map(), inside: new Set(), fired: new Set(), pending: new Set(), waiting: [], last: [] };
      visits.set(p.store, local);
      for (const n of starts) fire(p, local, n);
    }
    return local;
  }
  // Use the same pressed edge as movement controls. Proximity and current
  // line of sight are checked again on the host at the moment of interaction.
  if (talks.length) {
    const nearest = (p: Player, local: Local) => {
      let closest: (typeof talks)[number] | undefined,
        best = Infinity;
      if (!p.alive || p.spectating || local.choice || local.waiting.length || (local.nextTalk ?? 0) > game.clock.now) return;
      for (const event of talks) {
        if (local.pending.has(event.id) || (event.once && local.fired.has(event.id))) continue;
        const actor = scene.actor(event.object);
        if (!actor?.alive) continue;
        const distance = actor.distanceTo(p);
        if (distance > event.range || distance >= best || !actor.canSee(p)) continue;
        best = distance;
        closest = event;
      }
      return closest;
    };
    const interact = (p: Player, expected?: string) => {
      if (!p.alive || p.spectating) return;
      const local = initialize(p);
      const talk = nearest(p, local);
      if (!talk || (expected !== undefined && (expected !== local.hint || expected !== talk.id))) return;
      if (talk.once) local.fired.add(talk.id);
      local.nextTalk = game.clock.now + 0.55;
      local.hint = undefined;
      p.hud.widgetHandle('studioTalk').remove();
      scene.controller?.(talk.object)?.listen(p);
      fire(p, local, talk);
    };
    game.hud.define('studioTalk', {
      at: 'bottom',
      html: '<button class="talk" data-action="talk" data-value="{{id}}"><b>G</b><span>Talk to <strong>{{name}}</strong></span></button>',
      css: `.talk{margin-bottom:clamp(68px,13vh,108px);display:flex;align-items:center;gap:10px;background:#101b2ef5;
        border:1px solid #a9bad04d;box-shadow:0 4px 12px #08112342;color:#fff;font:600 14px/1.3 system-ui,sans-serif;
        padding:8px 14px 8px 8px;border-radius:13px;cursor:pointer}
        .talk b{background:#fbcb70;color:#24180e;width:26px;line-height:26px;text-align:center;border-radius:7px}
        .talk strong{color:#ffd78c}
        @media(pointer:coarse){
          .talk{font-size:calc(14px / var(--hud-zoom,1));min-height:calc(44px / var(--hud-zoom,1));
            border-radius:.9em;padding:.5em 1em;max-width:16em;overflow-wrap:anywhere}
          .talk b{display:none}.talk span:before{content:"";display:inline-block;width:.68em;height:.68em;
            background:#ffd78c;border-radius:22%;transform:rotate(45deg);margin:0 .68em .05em 0}
        }`,
      actions: { talk: interact },
    });
    game.clock.every(1 / 60, () => {
      for (const p of game.players) if (p.input.pressed('KeyG')) interact(p);
    });
    game.clock.every(0.15, () => {
      for (const p of game.players) {
        const local = visits.get(p.store);
        if (!local) continue;
        const current = local.choice && byId.get(local.choice.event);
        if (current?.type === 'talk' && p.alive) scene.controller?.(current.object)?.listen(p, 0.4);
        const talk = nearest(p, local);
        if (local.hint === talk?.id) continue;
        local.hint = talk?.id;
        if (!talk) p.hud.widgetHandle('studioTalk').remove();
        else {
          const o = targets.get(talk.object)!;
          p.hud.widget('studioTalk', { id: talk.id, name: o.actor?.name ?? (o.asset.split('/')[1] ?? o.asset.split(' ')[0]) });
        }
      }
    });
  }
  game.clock.every(0.1, () => {
    for (const p of game.players) {
      if (!p.alive) continue;
      const local = initialize(p);
      if (!local.choice && local.waiting.length) {
        const q = local.waiting.shift()!;
        run(p, local, q.event, q.id);
      }
      for (const n of enters) {
        if (n.once && local.fired.has(n.id)) continue;
        const pos = position(n.object);
        const dx = pos.x - p.position.x,
          dz = pos.z - p.position.z;
        const inside = local.inside.has(n.id);
        const range = n.range + (inside ? 0.25 : 0);
        if (dx * dx + dz * dz > range * range || Math.abs(pos.y - p.position.y) > Math.max(range, 2.5)) {
          local.inside.delete(n.id);
        } else if (!inside && !local.pending.has(n.id)) {
          local.inside.add(n.id);
          if (n.once) local.fired.add(n.id);
          fire(p, local, n);
        }
      }
      if (panels.length) update(p, local);
      // Send one tiny snapshot per change, including an empty one on a fresh
      // round. Repeat active slots for late clients and hot reloads. Models and
      // placements are part of the game, never part of a network message.
      if (hasProps && (local.refreshHands ?? 0) <= game.clock.now) {
        game.clients.send(p, 'studio.hands', { ...local.held });
        local.refreshHands = local.held?.left || local.held?.right ? game.clock.now + 2 : Infinity;
      }
    }
  });
  return (p: Player, object: string) => {
    for (const n of pickups) if (n.object === object) fire(p, initialize(p), n);
  };
}
