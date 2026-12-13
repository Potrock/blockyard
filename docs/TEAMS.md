# Team outfits and player cards

Keep the player's face, build and hair. A team outfit only changes clothing. You can also bring your own models or use a different style.

## Preview before editing

Call `preview_actor` with this JSON. It returns four stills of the same character. Change `view` to `back` to check the number. Add `"time": 1.16` to request just the second pose.

```json
{
  "options": true,
  "view": "front",
  "pose": "lineup",
  "actor": {
    "look": {
      "outerwear": "jersey", "jerseyNumber": "07",
      "top": "tank", "topColor": "#16767b", "accent": "#ffe173",
      "bottom": "shorts", "bottomColor": "#163659",
      "gloves": "wraps", "shoes": "sneakers"
    }
  }
}
```

- Use `top: 'tank'` for a number on both sides. Other tops leave room for an `emblem` in front. Use one or two digits as a string, or `''` for no number.
- Try `top: 'sweater'`, `emblem: 'wings'`, `hat: 'hockey'`, `hatColor: '#203454'`, `gloves: 'padded'` and `shoes: 'boots'` for a skater. Leave `hat` out to keep the player's own headwear. A Locker accessory has priority unless the game excludes its slot.
- In Studio, try **Playmaker** or **Skater** on a player or actor. Change **Outer layer** to **Jersey** to reveal the number field. Actor outfits call this field **Outerwear**.

## Use a portrait in your game

In `meta.ts`, import `teamPortrait` from `@platform`. Put the same list of names and uniforms in `wardrobe` that you show in the picker.

```ts
export const clubs = [
  { id: 'bay', city: 'Harbor', name: 'Tides', abbr: 'TID', color: '#16767b', trim: '#ffe173' },
  { id: 'sun', city: 'Sunset', name: 'Comets', abbr: 'COM', color: '#a33744', trim: '#fff0cd' },
];
export const wardrobe = clubs.map((team, index) => ({
  name: team.name,
  uniform: { top: 'tank', outerwear: 'jersey', jerseyNumber: '07', topColor: team.color,
    accent: team.trim, bottom: 'shorts', bottomColor: '#152a48' } as const,
  portrait: teamPortrait(index),
}));
```

Add `wardrobe` to `defineMeta`. In your own HUD widget use `<img data-outfit="{{$i}}" alt="">` in a `data-each` loop, or `<img data-outfit="0" alt="">` for one picture. The local player sees their own avatar. Use `portrait: { pose: 'wave', time: 0.47, yaw: -0.32 }` for a custom still. Angles are radians and time is in seconds. Leaving `portrait` out gives a relaxed standing pose.

## Use the ready-made picker

Import `defineTeamPicker` from `@platform/kits` and `clubs` and `wardrobe` from `./meta`. Register the widget once in your server's `setup(game)`. Check eligibility on the server before applying an outfit. Connect the callbacks to your own roster, spectator and match logic.

```ts
defineTeamPicker(game, 'clubs', {
  team(player, id) {
    const i = clubs.findIndex(team => team.id === id);
    if (i < 0) return;
    player.setUniform(wardrobe[i].uniform);
    player.color = clubs[i].color;
    player.hud.widgetHandle('clubs').remove();
  },
  watch(player) { player.hud.widgetHandle('clubs').remove(); },
  close() {},
});
game.events.on('playerJoin', ({ player }) => {
  if (player.bot) return;
  player.hud.widget('clubs', {
    live: 'Choose a side',
    teams: clubs.map(team => ({ ...team, roster: [], go: 'PLAY' })),
  });
});
```

Keep the card order aligned with `wardrobe`. Pass `roster: [{ name: 'Kai', kind: 'person' }]` for a player or `kind: 'bot'` for a bot. The current team can use `state: 'mine'` and `tag: 'HOME'`. A full team can display `disabled: true` and `go: 'FULL'`. For difficulty buttons pass `levels` with `id`, `name`, `blurb` and `selected` on each entry and add a `level(player, id)` callback.

See Block Jam and Block Ice for live team changes, bot substitution and spectator cameras.

## Keep score

Import `matchHud` from `@platform/kits`. Create one display in setup. Give it the ability
field that stores the local player's boost from 0 to 1. Add `charge: 'skate.wind'` if
you want a shot meter too. Both meters read the local prediction on the player's screen.

```ts
const display = matchHud(game, 'cup', { boost: 'skate.turbo', accent: '#9af4ff' });
const a = { def: clubs[0], score: 0 };
const b = { def: clubs[1], score: 0 };
display.score({ a, b, period: 'P1', clock: 120, possession: 0 });
```

Pass the remaining seconds or a string such as `'OT'`. Possession is `0` for A, `1` for B.
Leave it out for a loose ball. Call `score` on each tick. Only a change to the visible
scoreboard sends an update. Call `display.boost(player, onFire)` on joining a team and
when the player's streak changes, `display.clear(player)` when they leave and
`display.reset()` at the start of a new match.

Choose `hud: { nameTags: 'compact' }` in the shared definition to give players short
floating labels that move aside in a crowd. Use `badge: 'focus'` on the local player's
`client.hud.marker` to keep it visible. For a short announcement, create
`const calls = hud.announcer(client.hud, 'cup.calls')` in your client kit with `hud`
from `@platform/client/kits`. Call `calls.show('Overtime', 'First goal wins', '#67bcff')`
on the event, `calls.update(dt)` every frame and `calls.dispose()` on exit.
See [Posing it yourself](HUMANOID.md#posing-it-yourself) to fit a prop to both hands.

## Build stands from team colours

In your shared code, make two fabric palettes. Each pair has a base and shadow colour.
Pass `true` as the third argument to `arenaPaint` for a winter crowd.

```ts
import { arenaPaint } from '@platform/art';

const paint = arenaPaint(['#16767b', '#133955'], ['#a33744', '#662545']);
const crowd = paint.stands('cup', 'TIDES');
```

Add `...crowd.blocks` to the game's block definitions. Use a different lowercase
prefix for each arena. A sign can use up to ten letters, numbers, spaces and dashes.
In a `Blueprint` that includes these coordinates, step the rows up and back.

```ts
for (let row = 0; row < 12; row++) {
  const z = -12 - row;
  for (let x = -24; x <= 24; x++) {
    const aisle = (x + 6) % 12 === 0;
    arena.set(x, 65 + row, z, crowd.seat(x, row, z, aisle, true));
  }
}
```

The last argument shows the sign on row 3, centred on column zero. Aisles take
precedence over text. The same coordinates always give the same spectators. The
faces and scarves are painted tiles, so there is no character rig per seat.

For reverse views, `crowd.gallery(arena, 64, 24, 14, 31)` starts two short wings
at z = 14 and joins them with seats at z = 29 through 31. Leave room in the
blueprint from x = −27 through 26 and y = 64 through 78. Keep the main camera
in front of those seats, including when a player runs toward the near edge.

## Follow the play

Create one `sidelineCamera` from `@platform/client/kits` per screen. Use the
position you actually drew for the ball or puck. This keeps the camera and
marker in step with the hands during a dribble, pass or shot.

```ts
import { figures, sidelineCamera } from '@platform/client/kits';

const follow = sidelineCamera({
  floor: 64, halfLength: 14, halfWidth: 7.5,
  camera: { y: 69.6, z: 16.5, fov: 37, portraitFov: 48.5 },
});
const marker = {
  shape: 'halo' as const, edge: true, color: '#fff5c3',
  size: { world: 0.7, min: 18, max: 42 },
  inset: { sides: 21, top: 42, bottom: 31 },
};
```

Run this in a client kit's `frame(client, dt)` after posing the players.
Use `null` for `local` when watching. Set `scored` for one frame on a goal.

```ts
const local = watching ? null : client.me.position;
client.camera.take(follow(dt, client.view.camera.aspect, ball.position, local, scored));
client.hud.marker('cup.ball', ball.position, marker);
for (const player of client.figures.all) {
  if (player.player) figures.groundContact(client.scene, player, 64.016);
}
client.scene.contactShadow({ x: ball.position.x, y: 64.016, z: ball.position.z }, 0.24, 0.52);
```

Clear the marker with `client.hud.marker('cup.ball', null)` when the ball is out
of play or the kit is disposed. Contact shadows last one frame. Place them just
above a flat surface to avoid flicker. The first 128 share a draw even with
dynamic shadows disabled. Each character uses at most three, one under the
body and one for each planted foot.

### Let spectators change the view

Block Jam and Block Ice start with the broadcast view. Press **V**, use **LB**
on a controller, or tap **View**. While playing, the second angle follows you
and shows an arrow toward the action if it's far away. While watching, the
second angle follows possession. A third angle looks back across the field.

To use these controls, replace the standalone camera above with `matchCamera`
from `@platform/client/kits`. Bind `['KeyV', 'view']` to an available button
in both `gamepad` and `touch`. This example hides three actions while watching.

```ts
const view = matchCamera({
  floor: 64, halfLength: 14, halfWidth: 7.5,
  camera: { y: 69.6, z: 16.5, fov: 37 },
}, { Space: null, ShiftLeft: null, KeyE: null, KeyV: 'View' });
```

- In the kit's `controls` callback, call `view.controls(client, controls, playing)`
  before checking `controls.active`. Use team membership for `playing`.
- In `frame`, call `view.frame(client, dt, ball.position, local, scored, holderId)`.
  Supply the carrier's player ID to leave room for their head above the ball.
- Read `view.reverse` to switch any low walls or cutaways to the spectator's side.
  Make sure both sidelines have a clear view. The reverse angle is unavailable
  to an active player so left and right keep their meaning.
- For a custom binding, `controls.pressed('KeyV', true)` also hears the key
  when spectating. Pausing or opening a menu suspends these controls.
