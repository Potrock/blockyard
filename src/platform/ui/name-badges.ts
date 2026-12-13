/** All values are CSS pixels. Measure from the projected head so placement never
 * needs a layout read and scales with camera depth instead of window size. */
export interface NameBadge {
  x: number;
  y: number;
  pixelsPerUnit: number;
  width: number;
  height: number;
  focus: boolean;
  /** A short lift above another label, or -1 for a hidden label. */
  rise: number;
}

export function badgeName(name: string, bot: boolean) {
  if (!bot) return name;
  return name.match(/"([^"]+)"/)?.[1] || name.split(' ', 1)[0] || name;
}

// A label has four pixels of team colour and padding on both sides. The
// associated stylesheet clips long names to this bound on the first frame.
export function badgeWidth(label: string, bar: boolean) {
  return Math.min(126, Math.max(bar ? 72 : 46, label.length * 9 + 20));
}

function order(a: NameBadge, b: NameBadge) {
  // Give visible names first refusal on the next frame to avoid flashing
  // between two players walking side by side. Always place the focus first.
  return +b.focus - +a.focus || +(a.rise < 0) - +(b.rise < 0) || b.y - a.y;
}

const gap = 10;
const maxBadges = 48;

function clear(badges: NameBadge[], i: number, rise: number, width: number) {
  const self = badges[i];
  const bottom = self.y - gap - rise;
  const top = bottom - self.height;
  const margin = self.rise < 0 ? 5 : 2;
  if (top < 2 || self.x < self.width / 2 || self.x > width - self.width / 2) return false;
  for (let j = 0; j < Math.min(badges.length, maxBadges); j++) {
    if (i === j) continue;
    const other = badges[j];
    const apart = Math.abs(self.x - other.x) - self.width / 2 - margin;
    if (j < i && other.rise >= 0 && apart < other.width / 2) {
      const otherBottom = other.y - gap - other.rise;
      if (top < otherBottom + margin && bottom > otherBottom - other.height - margin) return false;
    }
    // Don't put a nearer player's name across a more distant player's eyes.
    const scale = other.pixelsPerUnit;
    if (apart < scale * 0.38 && bottom > other.y + scale * 0.14 && top < other.y + scale * 1.04) return false;
  }
  return true;
}

/** Keep the pointer attached to the player. Only the name moves, once at
 * most, so clusters don't grow into a stack over the whole screen. */
export function placeBadges(badges: NameBadge[], width: number) {
  badges.sort(order);
  for (let i = 0; i < badges.length; i++) {
    const b = badges[i];
    if (i >= maxBadges) b.rise = -1;
    else if (b.focus || clear(badges, i, 0, width)) b.rise = 0;
    else b.rise = clear(badges, i, 34, width) ? 34 : -1;
  }
}
