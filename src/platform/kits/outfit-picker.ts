import type { GameContext, GameMeta, Player } from '@platform';

/**
 * A selector for an open wardrobe. Every outfit listed here is freely selectable in this game.
 * A game with role restrictions or unlocks should apply its own rules before calling setUniform.
 * Use once in setup, then call update() during play. The game can show it from another menu too.
 */
export function outfitPicker(game: GameContext, meta: Pick<GameMeta, 'wardrobe'>, options: { showOnJoin?: boolean } = {}) {
  const outfits = meta.wardrobe?.slice(0, 32) ?? [];
  const choices = new Map<string, number>();
  const key = 'gameOutfits';
  const choose = (player: Player, i: number) => {
    if (!Number.isInteger(i) || i < 0 || i >= outfits.length) return false;
    player.setUniform(outfits[i].uniform);
    choices.set(player.id, i);
    return true;
  };
  const show = (player: Player) => {
    if (player.bot || outfits.length < 2) return;
    player.hud.widget(key, {
      outfits: outfits.map(({ name }, i) => ({ name, selected: choices.get(player.id) === i ? 'current' : '' })),
    });
  };
  game.hud.define(key, {
    at: 'center',
    modal: true,
    html: `<div class="picker"><h2>Choose an outfit</h2>
      <div class="choices">
        <button data-each="outfits" data-action="choose" data-value="{{$i}}" class="{{selected}}">
          <img data-outfit="{{$i}}" alt=""><b>{{name}}</b>
        </button>
      </div>
      <p>Change outfits any time with O.</p>
    </div>`,
    css: `.picker { box-sizing: border-box; width: min(90vw, 540px); max-height: 84vh; overflow: auto; padding: 18px; color: #fff;
        background: #101624f5; border-radius: 18px; border: 1px solid #ffffff33; font: 500 14px var(--sans); text-align: center }
      h2 { font: 700 26px var(--pixel); margin: 0 0 16px }
      .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(120px, 40%), 1fr)); gap: 8px }
      button { min-width: 0; display: grid; justify-items: center; align-content: center; color: inherit; background: #ffffff0b;
        padding: 12px 4px; gap: 8px; border: 1px solid #ffffff26; border-radius: 10px; font: inherit; cursor: pointer }
      button:hover, button:focus-visible, button.current { background: #284b60; border-color: #84d4ff }
      b { max-width: 100%; overflow-wrap: anywhere }
      img { width: 100%; height: clamp(92px, 20vh, 164px); object-fit: contain }
      p { color: #b7c6db; margin: 14px 0 0 }`,
    actions: {
      choose(player, value) {
        if (!/^\d{1,2}$/.test(value) || !choose(player, Number(value))) return;
        player.hud.widgetHandle(key).remove();
      },
    },
  });
  game.events.on('playerJoin', ({ player }) => choose(player, 0));
  game.events.on('playerReady', ({ player }) => {
    // Offline games start with a local player already present, without a playerJoin.
    if (!choices.has(player.id)) choose(player, 0);
    if (options.showOnJoin !== false) show(player);
  });
  game.events.on('playerLeave', ({ player }) => choices.delete(player.id));
  return {
    show,
    update() {
      for (const player of game.players) if (!player.bot && player.input.pressed('KeyO')) show(player);
    },
  };
}
