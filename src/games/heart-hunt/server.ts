import { defineServer } from '@platform';
import { melee } from '@platform/kits';
import { art, shared } from './shared';

/**
 * Tutorial game from docs/PLATFORM.md: find ten glowing hearts scattered around a pedestal.
 * Everything here uses the public API only.
 */
let found = 0;
let won = false;

export default defineServer(shared, {
  // Nothing to use but the bare fist.
  items: [melee()],
  setup(game) {
    // (How a heart looks is each screen's: `client.ts`.)
    game.items.define('heart', {
      kind: 'misc',
      name: 'Heart',
      onPickup(g, _count, player) {
        found++;
        player.achieve('first_heart'); // awarded once: after that it does nothing
        player.viewModel.play('reward');
        g.audio.play('pickup');
        g.fx.burst(player.position, art.bursts.collect);
        return true; // consumed instead of added to the inventory
      },
    });
    // The hearts found, as ten hearts across the top: a HUD widget of the game's own, filled in from data.
    game.hud.define('tally', {
      at: 'top',
      html: `<div class="pill"><span data-each="hearts" class="{{.}}">♥</span> <b>{{found}} / 10</b></div>`,
      css: `.pill { display: flex; align-items: center; gap: 3px; padding: 5px 14px; border-radius: 999px; white-space: nowrap;
                    background: var(--hud-paper); border: 2px solid var(--hud-fg); color: var(--hud-fg); font: 600 clamp(13px, 4.4vw, 20px) var(--sans) }
            .found { color: var(--hud-accent); text-shadow: 0 0 8px var(--hud-accent) }
            .missing { color: #aa7b8c }
            b { margin-left: 8px; font-size: 14px; font-variant-numeric: tabular-nums }`,
    });
  },

  start(game) {
    found = 0;
    won = false;
    for (let i = 0; i < 10; i++) {
      const a = game.rng.range(0, Math.PI * 2);
      let r = game.rng.range(8, 36);
      let x = Math.cos(a) * r;
      let z = Math.sin(a) * r;
      let ground = game.world.surfaceY(x, z);
      // Keep pickups off the lanterns, trees and jewel, and out of arm's reach at spawn.
      while (r < 20 && (ground > 69 || Math.hypot(x - 0.5, z - 12.5) < 3)) {
        r += 1;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        ground = game.world.surfaceY(x, z);
      }
      game.items.spawnPickup('heart', { x, y: ground + 1.5, z }, { beam: art.colors.accent, despawn: 1e9 });
    }
    game.hud.banner('Heart Hunt', 'Follow the beams');
  },

  update(game) {
    // Every tick: only what changed reaches the screen.
    game.hud.widget('tally', { found, hearts: Array.from({ length: 10 }, (_, i) => (i < found ? 'found' : 'missing')) });
    if (found === 10 && !won) {
      won = true;
      // A hunt everyone shares: all ten found is everyone's, and quickly if the clock's under 2:00.
      for (const p of game.players) {
        p.achieve('all_hearts');
        if (game.clock.now < 120) p.achieve('speedy');
      }
      game.fx.fireworks(game.player.position, 4);
      game.audio.play('victory');
      game.hud.screen({
        title: 'You found them all!',
        tone: 'victory',
        icon: { item: 'heart' },
        buttons: [
          { label: 'Play again', primary: true, onClick: () => game.restart() },
          { label: 'Switch game', onClick: () => game.exit() },
        ],
      });
    }
  },
});
