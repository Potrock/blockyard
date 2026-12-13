import type { GameContext, Pickup, Player, Vec3 } from '@platform';
import { courseTime, type CoursePlan, type CourseProgress } from '@platform/art';
import type { mountScene } from './scene';

interface Runner {
  count: number;
  falls: number;
  start: number | null;
  best: number | null;
  last?: CourseProgress;
  refresh: number;
}

/** Rules shared by the short Studio courses. Each player's timer starts on movement.
 * The garden and the relay are co-op, with one clock and a shared objective. */
export function courseRun(plan: CoursePlan) {
  const { kind, points } = plan;
  const hunt = kind === 'hunt',
    rover = kind === 'rover',
    team = hunt || rover;
  const record = 'time:' + kind + ':' + points.length;
  const start = { x: 0.5, y: 70.1, z: 0.5 };
  const runners = new Map<Player, Runner>();
  let progress = 0,
    started: number | null = null,
    won = false;
  let hearts: Pickup[] = [];
  const setup = (game: GameContext) => {
    game.events.on('playerLeave', ({ player }) => runners.delete(player));
    if (!hunt) return;
    game.items.define('token', {
      kind: 'misc',
      name: 'Heart',
      onPickup(g, _count, player) {
        if (won) return false;
        progress++;
        player.viewModel.play('reward');
        ping(g, player.position, progress, player);
        return true;
      },
    });
  };
  function ping(game: GameContext, at: Vec3, n: number, player?: Player) {
    game.fx.burst(
      { x: at.x, y: at.y + 0.52, z: at.z },
      {
        count: 18,
        life: 0.61,
        size: 0.093,
        spread: 0.5,
        speed: 2.15,
        gravity: -1.4,
        glow: 0.76,
        color: hunt ? '#ff6b8c' : '#ffcf62',
        collide: false,
      },
    );
    (team ? game : player!).audio.play('pickup', { pitch: 1 + ((n - 1) % 8) * 0.07 });
  }
  const begin = (game: GameContext) => {
    runners.clear();
    won = false;
    progress = 0;
    started = null;
    game.hud.crosshair(false);
    api.scene?.remoteHints(false);
    if (hunt)
      hearts = points.map(([x, z]) =>
        game.items.spawnPickup('token', { x: x + 0.5, y: 70.6, z: z + 0.5 }, { beam: '#ff88a7', despawn: 1e9, reach: 1.55 }),
      );
  };
  function enter(player: Player) {
    const best = player.store.get<number>(record);
    const runner: Runner = {
      count: 0,
      falls: 0,
      start: null,
      best: typeof best === 'number' && Number.isFinite(best) && best > 0 ? best : null,
      refresh: 0,
    };
    runners.set(player, runner);
    return runner;
  }
  function placeAfterFall(player: Player, runner: Runner) {
    const prev = !team && runner.count ? points[runner.count - 1] : null;
    const p = prev ? { x: prev[0] + 0.5, y: 70.1, z: prev[1] + 0.5 } : start;
    let yaw = 0;
    if (!team) {
      const [x, z] = points[runner.count];
      yaw = Math.atan2(p.x - x - 0.5, p.z - z - 0.5);
    }
    player.teleport(p, yaw, kind === 'jumps' ? -0.24 : -0.07);
    runner.falls++;
  }
  const update = (game: GameContext, goal: string) => {
    if (won) return;
    const now = game.clock.now;
    const scene = api.scene;
    const cars = scene?.rovers;
    if (rover) {
      const [x, z] = points[progress];
      const movers = cars?.length ? cars : game.players;
      if (movers.some(({ position: p }) => Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 1.55 && Math.abs(p.y - 70) < 2)) {
        progress++;
        ping(game, { x: x + 0.5, y: 70, z: z + 0.5 }, progress);
      }
    }
    let winner: Player | undefined;
    for (const player of game.players) {
      const r = runners.get(player) ?? enter(player);
      const p = player.position;
      if (p.y < 64) {
        placeAfterFall(player, r);
        continue;
      }
      const moving = Math.hypot(p.x - start.x, p.z - start.z) > 0.25;
      if (team) {
        if (started === null && (progress || (cars?.length && rover ? scene?.remote(player) : moving))) started = now;
        r.start = started;
        r.count = progress;
      } else {
        if (moving && r.start === null) r.start = now;
        const [x, z] = points[r.count];
        const grounded = kind !== 'jumps' || (player.onGround && p.y < 70.25);
        const width = kind === 'jumps' ? 1.5 : 2.5;
        if (Math.abs(p.x - x - 0.5) < width && Math.abs(p.z - z - 0.5) < 1.5 && grounded && p.y >= 69.9 && p.y < 73) {
          r.count++;
          ping(game, p, r.count, player);
        }
      }
      if (r.count === points.length) {
        winner = player;
        break;
      }
    }
    won = !!winner;
    const active = rover && cars?.length;
    for (const player of game.players) {
      const r = runners.get(player) ?? enter(player);
      const remote = won ? null : (scene?.remote(player)?.id ?? null);
      const pos = player.position;
      const nearby = !!cars?.some(({ position: q }) => Math.hypot(pos.x - q.x, pos.y + 0.6 - q.y, pos.z - q.z) <= 3);
      const count = team ? progress : r.count;
      const before = r.last;
      if (
        !won &&
        before &&
        before.goal === goal &&
        before.count === count &&
        before.remote === remote &&
        before.nearby === nearby &&
        before.extra === r.falls &&
        (before.elapsed === null) === (r.start === null) &&
        now < r.refresh
      )
        continue;
      const elapsed = r.start === null ? null : now - r.start;
      const data: CourseProgress = { goal, count, elapsed, remote, nearby, best: r.best, won, extra: r.falls };
      game.clients.send(player, 'course.progress', data);
      if (before?.remote !== remote || (now >= r.refresh && remote !== null)) game.clients.send(player, 'course.remote', remote);
      if (!before || before.count !== count || won) {
        const point = points[count];
        const last = hunt && points.length - count === 1 ? hearts.find((h) => h.alive)?.position : undefined;
        const target =
          !point || won ? null : hunt ? (last ?? null) : { x: point[0] + 0.5, y: kind === 'jumps' ? 70.58 : 71.23, z: point[1] + 0.5 };
        player.hud.marker('next', target, {
          color: '#ffe376',
          shape: rover ? 'ring' : 'diamond',
          edge: true,
          pulse: true,
          size: rover ? 29 : 15,
          label: rover ? 'Pad ' + (count + 1) : last ? 'Last heart' : undefined,
        });
      }
      if (active && cars && (!before || before.count !== count || before.remote !== remote || won)) {
        player.hud.radar(
          won
            ? null
            : {
                center: scene?.remote(player) ?? cars[0],
                range: 18,
                at: 'top-left',
                blips: points.map(([x, z], i) => ({
                  x: x + 0.5,
                  z: z + 0.5,
                  color: i === count ? '#ffdd5b' : i < count ? '#51f6bb' : '#dbe8f6',
                  size: i === count ? 12 : 7,
                })),
              },
        );
      }
      r.last = data;
      r.refresh = now + 2;
    }
    if (!winner) return;
    const win = runners.get(winner)!;
    const seconds = Math.max(0.01, now - ((team ? started : win.start) ?? now));
    const fresh = win.best === null || seconds < win.best;
    for (const player of game.players) {
      if (!team && player !== winner) continue;
      const r = runners.get(player)!;
      if (r.best === null || seconds < r.best) player.store.set(record, seconds);
      player.achieve('finish');
      player.animate('victory');
      game.fx.fireworks(player.position, 3);
    }
    game.audio.play('victory');
    game.hud.screen({
      title: hunt ? 'Every heart found!' : rover ? 'Circuit complete!' : game.players.length > 1 ? winner.name + ' wins!' : 'Finish!',
      subtitle: team ? 'Team time' : game.players.length === 1 && fresh && win.best !== null ? 'New personal best' : 'Course time',
      stats: [
        ['Time', courseTime(seconds)],
        [goal, String(points.length)],
        ...(team ? [] : [['Falls', String(win.falls)] as [string, string]]),
      ],
      tone: 'victory',
      buttons: [{ label: hunt ? 'Play again' : 'Race again', primary: true, onClick: () => game.restart() }],
    });
  };
  const api = { scene: undefined as ReturnType<typeof mountScene> | undefined, setup, start: begin, update };
  return api;
}
