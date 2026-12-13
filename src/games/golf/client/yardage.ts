import { course, Surf } from '../course';
import { flightAt, type GolfState } from './state';
import { clamp } from '../scale';

type Point = { x: number; z: number };
const W = 106, H = 168;
const fills: Record<Surf, string> = {
  [Surf.Out]: '#163c3c', [Surf.Deep]: '#1c5149', [Surf.Rough]: '#36775a',
  [Surf.Fairway]: '#79bb6e', [Surf.Fringe]: '#a6d773', [Surf.Green]: '#c2ec83',
  [Surf.Tee]: '#a3dc83', [Surf.Sand]: '#f6d99a', [Surf.Water]: '#3caed5', [Surf.Path]: '#bdaf88',
};

/** A true plan view, rotated so the pin is up the page. Leave a margin for doglegs. */
export function holeMap(i: number) {
  const hole = course.holes[i];
  const { tee, green: { pin } } = hole;
  const len = Math.hypot(pin.x - tee.x, pin.z - tee.z);
  const dx = (pin.x - tee.x) / len, dz = (pin.z - tee.z) / len;
  let left = 0, right = 0;
  const side = (p: Point) => -(p.x - tee.x) * dz + (p.z - tee.z) * dx;
  for (let j = 1; j < 20; j++) {
    const s = side(course.point(i, j * hole.len / 20, 0));
    left = Math.min(left, s);
    right = Math.max(right, s);
  }
  const scale = Math.min((H - 34) / len, W / (right - left + 49));
  const start = (H + len * scale) * .5;
  const edge = (W - (left + right) * scale) * .5;
  function plot(p: Point) {
    const ahead = (p.x - tee.x) * dx + (p.z - tee.z) * dz;
    return { x: edge + side(p) * scale, y: start - ahead * scale };
  }
  function sample(x: number, y: number) {
    const s = (x - edge) / scale, a = (start - y) / scale;
    const ground = course.ground(tee.x + dx * a - dz * s, tee.z + dz * a + dx * s);
    return ground.hole === i ? ground.surf : Surf.Out;
  }
  return { plot, sample, pin: plot(pin), tee: plot(tee) };
}

/** Paint a few rows per frame on a hole change. While aiming, only redraw if a marker moved. */
export class Yardage {
  private readonly sheet = document.createElement('canvas');
  private readonly ink = this.sheet.getContext('2d')!;
  private readonly pen: CanvasRenderingContext2D;
  private map!: ReturnType<typeof holeMap>;
  private hole = -1;
  private row = 0;
  private last = '';

  constructor(private canvas: HTMLCanvasElement) {
    this.sheet.width = W;
    this.sheet.height = H;
    canvas.width = 2 * W;
    canvas.height = 2 * H;
    this.pen = canvas.getContext('2d')!;
    this.pen.scale(2, 2);
    this.pen.imageSmoothingEnabled = false;
  }

  private paint() {
    const g = this.ink;
    const end = Math.min(H, this.row + 10);
    for (; this.row < end; this.row++) {
      let prev: Surf = Surf.Out, start = 0;
      for (let x = 0; x <= W; x++) {
        const next = x === W ? Surf.Out : this.map.sample(x + .5, this.row + .5);
        if (next === prev) continue;
        if (prev !== Surf.Out) {
          g.fillStyle = fills[prev];
          g.fillRect(start, this.row, x - start, 1);
        }
        prev = next;
        start = x;
      }
    }
    if (this.row < H) return;
    // Depth cues on the rough. These stamps correspond to actual trees.
    for (const tree of course.trees) {
      const p = this.map.plot(tree);
      if (p.x < 0 || p.x >= W || p.y < 0 || p.y >= H) continue;
      const x = Math.round(p.x), y = Math.round(p.y);
      g.fillStyle = '#132e34';
      g.fillRect(x - 1, y, 3, 3);
      g.fillStyle = tree.kind === 'birch' ? '#70a45a' : '#2b6551';
      g.fillRect(x - 1, y - 1, 2, 2);
    }
    this.canvas.hidden = false;
  }

  frame(st: GolfState, me: Point) {
    const r = st.round;
    if (!r || r.mode === 'done') { this.canvas.hidden = true; return; }
    if (this.hole !== r.hole) {
      this.canvas.hidden = true;
      this.hole = r.hole;
      this.map = holeMap(r.hole);
      this.ink.fillStyle = fills[Surf.Out];
      this.ink.fillRect(0, 0, W, H);
      this.row = 0;
      this.last = '';
    }
    if (this.row < H) this.paint();
    if (this.row < H) return;
    const { plot, pin } = this.map;
    const here = plot(me);
    const planned = r.mode === 'address' && st.landing ? plot(st.landing) : null;
    const f = st.me ? st.flights.get(st.me) : null;
    const ball = f ? plot(flightAt(f, Math.min(f.t, f.length))) : r.ball ? plot(r.ball) : null;
    const key = (p: { x: number; y: number } | null) => p ? Math.round(p.x * 2) + ',' + Math.round(p.y * 2) : '';
    const next = key(here) + '/' + key(planned) + '/' + key(ball);
    if (this.last === next) return;
    this.last = next;

    const g = this.pen;
    g.drawImage(this.sheet, 0, 0);
    function dot(p: { x: number; y: number }, radius: number, fill: string, stroke: string) {
      g.beginPath();
      g.arc(clamp(p.x, 3, W - 3), clamp(p.y, 3, H - 3), radius, 0, 2 * Math.PI);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = stroke;
      g.stroke();
    }
    if (ball && planned) {
      g.strokeStyle = '#fffce6';
      g.lineWidth = 1.25;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(ball.x, ball.y);
      g.lineTo(planned.x, planned.y);
      g.stroke();
      g.setLineDash([]);
      dot(planned, 4.5, '#0003', '#fff');
    }
    // Flagstick and cup.
    dot(pin, 2.5, '#20342f', '#fff');
    g.fillStyle = '#fff';
    g.fillRect(pin.x - .6, pin.y - 12, 1.2, 12);
    g.fillStyle = '#ff5856';
    g.fillRect(pin.x + .5, pin.y - 12, 8, 5);
    dot(here, 4.3, '#fbb555', '#183634');
    if (ball) dot(ball, 2.8, '#fff', '#16352f');
  }
}
