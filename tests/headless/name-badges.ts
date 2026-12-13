import { equal, ok } from 'node:assert/strict';
import { badgeName, badgeWidth, placeBadges, type NameBadge } from '../../src/platform/ui/name-badges';

const badge = (x: number, y: number, focus = false, bar = false): NameBadge => ({
  x,
  y,
  focus,
  rise: 0,
  pixelsPerUnit: 36,
  width: badgeWidth('Player', bar),
  height: bar ? 29 : 21,
});

export default function badges() {
  equal(badgeName('Dez "Torch" Parker', true), 'Torch');
  equal(badgeName('Dez "Torch" Parker', false), 'Dez "Torch" Parker');
  equal(badgeName('Mara Bow', true), 'Mara');
  equal(badgeName('Kai', false), 'Kai');
  equal(badgeWidth('XX'.repeat(5000), false), 126);
  const local = badge(200, 150, true, true);
  const mate = badge(232, 150);
  const visitor = badge(180, 150);
  const edge = badge(5, 20);
  const list = [mate, edge, visitor, local];
  placeBadges(list, 480);
  equal(local.rise, 0);
  equal(mate.rise, 34);
  equal(visitor.rise, -1);
  equal(edge.rise, -1);
  const second = badge(200, 200);
  placeBadges([local, second], 480);
  // A readable name cannot fit between the heads or across the other player's eyes.
  equal(second.rise, -1);
  visitor.x = 96;
  placeBadges(list, 480);
  equal(visitor.rise, 0);

  const crowd = Array.from({ length: 64 }, (_, i) => badge(0, 0, i === 63, i % 4 === 1));
  const me = crowd[63];
  for (let frame = 0; frame < 240; frame++) {
    for (const [i, b] of crowd.entries()) {
      b.x = 320 + Math.sin(frame / 31 + i) * (b.focus ? 230 : 315);
      b.y = 180 + Math.cos(frame / 40 + i * i) * 112;
    }
    placeBadges(crowd, 640);
    equal(me.rise, 0);
    const visible = crowd.filter((b) => b.rise >= 0);
    for (const [i, b] of visible.entries()) {
      const bottom = b.y - 10 - b.rise;
      for (const r of visible.slice(0, i)) {
        const other = r.y - 10 - r.rise;
        ok(
          Math.abs(b.x - r.x) >= (b.width + r.width) / 2 || bottom <= other - r.height || other <= bottom - b.height,
          'badges stay separate at frame ' + frame,
        );
      }
    }
  }
}
