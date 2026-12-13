import type { GameDefinition } from '../api/types';
import { IDLE_INPUT, type HostEvent, type PlayerInput } from '../net/protocol';
import type { PlayerSim } from '../sim/player';
import type { TestControls, TestFrame, TestPlan, TestReport, TestWorld, XYZ } from '../studio/playtest-model';
import { checkpoints } from '../studio/playtest-checks';
import { GameHost } from './game';

const DEG = Math.PI / 180;
const rounded = (n: number) => Math.round(n * 1000) / 1000;
const point = (p: XYZ): XYZ => ({ x: rounded(p.x), y: rounded(p.y), z: rounded(p.z) });
const distance = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Expose only the labels displayed by Studio. The answer token stays inside this room.
function conversation(p: PlayerSim) {
  const talk = p.api.hud.widgetHandle('studioTalk');
  const choice = p.api.hud.widgetHandle('studioChoice');
  const label = (s: unknown) => (typeof s === 'string' ? s.slice(0, 200) : '');
  const name = talk.shown ? label(talk.data.name) : '';
  if (!choice.shown) return name ? { talk: name } : {};
  const { title, text, yes, no } = choice.data;
  return { dialogue: { title: label(title), text: label(text), yes: label(yes), no: label(no) } };
}

function cast(host: GameHost) {
  const characters: NonNullable<TestFrame['characters']> = [];
  for (const actor of host.sim.entities.all()) {
    if (!actor.type.startsWith('scene-')) continue;
    characters.push({ id: actor.type.slice(6, 46), ...point(actor.position) });
    if (characters.length === 8) break;
  }
  return characters.length ? { characters } : {};
}

function controls(p: PlayerSim, previous: PlayerInput, input: TestControls = {}): PlayerInput {
  const down = input.keys ?? [];
  const buttons = input.click === 'primary' ? 1 : input.click === 'secondary' ? 4 : 0;
  return {
    ...IDLE_INPUT,
    active: true,
    viewSeq: p.viewSeq,
    down,
    pressed: down.filter((k) => !previous.down.includes(k)),
    buttons,
    clicked: buttons & ~previous.buttons,
    yaw: input.yaw === undefined ? p.yaw : input.yaw * DEG,
    pitch: input.pitch === undefined ? p.pitch : input.pitch * DEG,
  };
}

function inspect(host: GameHost, at: XYZ, plan: TestPlan): TestWorld {
  const sim = host.sim,
    world = sim.ctx.world;
  const radius = plan.radius;
  const x0 = Math.floor(at.x) - radius;
  const z0 = Math.floor(at.z) - radius;
  const rows: string[] = [];
  const symbols = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const names = new Map<string, string>();
  let low = Infinity,
    high = -Infinity;
  for (let z = z0; z <= z0 + 2 * radius; z++) {
    let row = '';
    for (let x = x0; x <= x0 + 2 * radius; x++) {
      const y = world.surfaceY(x, z);
      if (y < 0) {
        row += '?';
        continue;
      }
      low = Math.min(low, y);
      high = Math.max(high, y);
      const name = world.blockName(world.getBlock(x, y, z)).slice(0, 80);
      if (!names.has(name) && names.size < symbols.length) names.set(name, symbols[names.size]);
      row += names.get(name) ?? '*';
    }
    rows.push(row);
  }
  const legend = Object.fromEntries(Array.from(names, ([name, key]) => [key, name]));
  const objects: TestWorld['objects'] = [];
  const near = (p: XYZ) => Math.abs(p.x - at.x) <= radius + 1 && Math.abs(p.z - at.z) <= radius + 1;
  for (const e of sim.entities.all()) {
    if (near(e.position)) objects.push({ ...point(e.position), kind: 'entity', name: e.type.slice(0, 80), id: e.id });
  }
  for (const drop of sim.items.frame()) {
    if (near(drop)) objects.push({ ...point(drop), kind: 'pickup', name: drop.item.slice(0, 80), id: drop.id });
  }
  for (const prop of sim.props.frame()) {
    const [x, y, z] = prop.p;
    if (near({ x, y, z })) objects.push({ ...point({ x, y, z }), kind: 'prop', name: String(prop.model).slice(0, 80), id: prop.id });
  }
  const blocks = (plan.probes ?? []).map(({ x, y, z }) => {
    const loaded = host.world.world.has_column(Math.floor(x / 16), Math.floor(z / 16));
    const info = loaded ? world.blockInfo(world.getBlock(x, y, z)) : null;
    return { x, y, z, block: info?.variant.slice(0, 100) ?? null, solid: info?.solid ?? null, light: info?.light ?? null };
  });
  return {
    at,
    objects: objects.sort((a, b) => distance(a, at) - distance(b, at)).slice(0, 64),
    blocks,
    grid: { x: x0, z: z0, rows, legend, minY: isFinite(low) ? low : null, maxY: isFinite(high) ? high : null },
  };
}

// Only the two public action IDs from the slot snapshot may appear in a report.
type Slots = { leftProp?: string; rightProp?: string };
const actionId = (v: unknown) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : undefined;

// Keep HUD summaries short. Never serialize a game's arbitrary message payload or player store.
function eventsAt(emit: (event: TestReport['events'][number]) => void, batch: HostEvent[], tick: number, player: number, slots: Slots) {
  for (const event of batch) {
    if (event.t !== 'call') continue;
    const { method, args, to } = event.call;
    if (event.call.target === 'message' && method === 'studio.hands') {
      const hands = args[0] as { left?: unknown; right?: unknown } | undefined;
      slots.leftProp = actionId(hands?.left);
      slots.rightProp = actionId(hands?.right);
    }
    if (event.call.target !== 'hud') continue;
    if ((!to && player !== 1) || !['toast', 'banner', 'screen', 'stat', 'objective', 'widget', 'scoreboard'].includes(method)) continue;
    const parts: string[] = [];
    for (const arg of args.slice(0, 4)) {
      if (typeof arg === 'string' || typeof arg === 'number') parts.push(String(arg).slice(0, 100));
      else if (arg && typeof arg === 'object') {
        const value = arg as Record<string, unknown>;
        for (const k of ['title', 'text', 'label', 'goal', 'count', 'total', 'value']) {
          const field = value[k];
          if (typeof field === 'string' || typeof field === 'number') parts.push(String(field).slice(0, 100));
        }
      }
    }
    const text = parts.join(' · ').slice(0, 180);
    if (!text) continue;
    emit({ tick, player, name: method, text, ...(!to && { shared: true }) });
  }
}

/** A disposable guest room in the existing package test worker or sandbox process.
 * Feed ordinary game inputs only. No development commands, accounts, saved world or client code. */
export function runPlaytest(
  def: GameDefinition,
  wasm: BufferSource | WebAssembly.Module,
  plan: TestPlan,
  error: (e: unknown) => void,
): TestReport {
  const host = new GameHost(def, {
    engine: wasm,
    seed: plan.seed,
    remote: true,
    room: 'test',
    cheats: false,
    dev: false,
    player: { id: 'p1', name: 'Scout' },
    onError: error,
    radius: 4,
    budget: 8,
  });
  try {
    const pilots = Array.from({ length: plan.players }, (_, i) => {
      const { id } = host.connect();
      const name = 'Scout ' + (i + 1);
      host.command(id, { t: 'start', name });
      const p = host.sim.players.find((p) => !p.vacant && p.name === name);
      if (!p) throw Error('This game did not admit test player ' + (i + 1));
      return { id, p, start: point(p.state), last: IDLE_INPUT, slots: {} as Slots };
    });
    let tick = 0;
    const events: TestReport['events'] = [];
    const lastText = new Map<string, string>();
    const gates = checkpoints(plan);
    const emit = (event: TestReport['events'][number]) => {
      const key = (event.shared ? 'all' : event.player) + '/' + event.name;
      if (lastText.get(key) === event.text) return;
      lastText.set(key, event.text);
      gates.message(event);
      events.push(event);
      if (events.length > 48) events.splice(8, 1);
    };
    const snapshot = (): TestFrame => ({
      tick,
      players: pilots.map(({ p, start, slots }, i) => ({
        player: i + 1,
        ...point(p.state),
        yaw: rounded(p.yaw / DEG),
        pitch: rounded(p.pitch / DEG),
        distance: rounded(distance(p.state, start)),
        grounded: p.state.onGround,
        health: rounded(p.api.health),
        alive: p.api.alive,
        finished: p.api.achieved('finish'),
        held: p.inventory.held?.item.slice(0, 80),
        ...slots,
        vehicle: p.vehicle?.name.slice(0, 80),
        ...conversation(p),
      })),
      ...cast(host),
      entities: host.sim.entities.count(),
      props: host.sim.props.frame().length,
      pickups: host.sim.items.frame().length,
    });
    const frames = [snapshot()];
    const trail: NonNullable<TestReport['trail']> = [];
    const sample = () => trail.push({ tick, players: pilots.map(({ p }) => [rounded(p.state.x), rounded(p.state.z)]) });
    sample();
    gates.visit(0, frames[0]);
    const dt = 1 / 30;
    for (const step of plan.steps) {
      for (let i = 0; i < step.ticks; i++) {
        tick++;
        for (const [k, pilot] of pilots.entries()) {
          const action = step.inputs?.[k]?.answer;
          if (i === 0 && action) {
            const widget = 'studioChoice';
            const choice = pilot.p.api.hud.widgetHandle(widget);
            const token = choice.shown && choice.data.id;
            if (typeof token !== 'string' || !token) {
              error(new Error(`Player ${k + 1} has no open dialogue at tick ${tick}. Check the previous frame for talk or dialogue.`));
            } else {
              host.command(pilot.id, {
                t: 'message',
                msg:
                  action === 'close'
                    ? { t: 'widgetClosed', widget, player: '' }
                    : { t: 'widgetAction', widget, player: '', action, value: token.slice(0, 200) },
              });
            }
          }
          const input = controls(pilot.p, pilot.last, step.inputs?.[k]);
          host.command(pilot.id, { t: 'input', input, dt, seq: tick });
          pilot.last = input;
        }
        const batches = host.step(dt);
        for (const [k, pilot] of pilots.entries()) eventsAt(emit, batches.get(pilot.id)?.events ?? [], tick, k + 1, pilot.slots);
        if (tick % 6 === 0 || i === step.ticks - 1) sample();
      }
      const frame = snapshot();
      gates.visit(frames.length, frame);
      frames.push(frame);
    }
    const last = frames.at(-1)!;
    const checks = gates.results;
    const world = inspect(host, point(last.players[0]), plan);
    for (const { id } of pilots) host.disconnect(id);
    return { seed: host.seed, ticks: tick, events, frames, trail, world, checks, passed: checks.every((c) => c.passed) };
  } finally {
    host.dispose();
  }
}
