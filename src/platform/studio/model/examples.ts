import { readDesign, type Block, type Part, type Design, type Paint, type Pose } from './design';

export type Example = 'koi' | 'mill' | 'blank';

/** A jointed fish. Unposed coordinates are shared across the rig. */
function koi(): Design {
  const white = '#fff4de',
    coral = '#ff6633',
    china = '#336171',
    peach = '#ffb56b',
    red = '#cf3e30',
    cream = '#ffdfaa',
    ink = '#182b3c',
    gold = '#ffc533';
  const body: Block[] = [
    [-4, 5, -10, 8, 10, 19, cream],
    [-5, 6, -8, 10, 10, 18, white],
    [-6, 7, -6, 12, 8, 14, white],
    [-4, 7, 10, 8, 7, 2, white],
    [-3, 7, 12, 6, 4, 1, white],
    [-3, 9, 12, 6, 1, 1, coral],
    [-2, 8, 13, 4, 1, 1, red],
    [-2, 7, 12, 4, 1, 1, peach],
    [-3, 15, -7, 6, 2, 11, white],
    [-2, 15, 2, 4, 2, 7, coral],
    [-4, 13, 4, 8, 3, 5, coral],
    [-3, 14, 6, 6, 2, 4, coral],
    [-1, 15, 9, 3, 1, 2, peach],
    [-2, 16, 4, 4, 1, 4, peach],
    [-6, 10, -4, 4, 5, 5, coral],
    [-4, 14, -5, 5, 3, 5, coral],
    [-5, 8, -2, 2, 4, 5, red],
    [-6, 9, -2, 1, 3, 4, coral],
    [1, 11, -1, 5, 4, 5, coral],
    [1, 14, -2, 4, 2, 5, coral],
    [4, 8, -4, 2, 3, 4, china],
    [5, 8, -1, 1, 2, 2, coral],
    [-2, 12, -9, 5, 4, 3, china],
    [-4, 8, -9, 2, 5, 3, coral],
    [-1, 16, -7, 2, 2, 8, peach],
    [0, 18, -6, 1, 1, 7, gold],
    [0, 19, -4, 1, 1, 3, white],
  ];
  const mirror = (s: number, x: number, y: number, z: number, w: number, h: number, d: number, color: Paint): Block => [
    s > 0 ? x : -x - w,
    y,
    z,
    w,
    h,
    d,
    color,
  ];
  const fins: Part[] = [];
  for (const s of [-1, 1]) {
    const b = (x: number, y: number, z: number, w: number, h: number, d: number, color: Paint) => mirror(s, x, y, z, w, h, d, color);
    body.push(
      b(4, 9, 7, 2, 4, 3, ink),
      b(4, 9, 9, 2, 4, 2, ink),
      b(5, 11, 10, 1, 1, 1, 'light'),
      b(5, 8, 6, 1, 1, 3, peach),
      b(5, 9, 4, 1, 3, 1, cream),
      b(2, 9, 12, 1, 1, 3, gold),
      b(3, 9, 14, 2, 1, 1, peach),
      b(4, 8, 14, 1, 1, 1, gold),
    );
    fins.push({
      id: s === 1 ? 'fin-r' : 'fin-l',
      parent: 'body',
      pivot: [5 * s, 8, 3],
      boxes: [
        b(5, 8, -2, 3, 1, 6, red),
        b(7, 8, -4, 3, 1, 7, coral),
        b(9, 8, -5, 3, 1, 6, peach),
        b(11, 8, -6, 2, 1, 5, cream),
        b(12, 8, -6, 2, 1, 3, white),
        b(8, 8, 2, 2, 1, 1, gold),
        b(9, 8, -2, 3, 1, 1, cream),
      ],
      keys: [
        { at: 0, rotate: [0, 0, -12 * s] },
        { at: 0.55, rotate: [8, 10 * s, 19 * s] },
        { at: 1.2, rotate: [-5, 3 * s, -28 * s] },
        { at: 1.8, rotate: [4, -5 * s, 4 * s] },
      ],
    });
  }
  return readDesign({
    id: 'cloud-koi',
    name: 'Cloud koi',
    unit: 16,
    finish: 'Coast',
    duration: 2.4,
    parts: [
      {
        id: 'body',
        pivot: [0, 10, 0],
        boxes: body,
        keys: [
          { at: 0, rotate: [3, -6, 0] },
          { at: 0.6, rotate: [-4, 1, 3], move: [0, 1.1, 0] },
          { at: 1.2, rotate: [-1, 6, 0], move: [0, 1.5, 0] },
          { at: 1.8, rotate: [4, 0, -3], move: [0, 0.45, 0] },
        ],
      },
      ...fins,
      {
        id: 'tail',
        parent: 'body',
        pivot: [0, 10, -8],
        boxes: [
          [-3, 7, -14, 6, 7, 5, white],
          [-2, 8, -16, 4, 5, 4, cream],
          [-3, 10, -14, 3, 4, 3, coral],
          [-2, 13, -14, 4, 2, 5, coral],
          [1, 8, -14, 2, 4, 3, peach],
        ],
        keys: [
          { at: 0, rotate: [0, 4, 0] },
          { at: 0.55, rotate: [0, 24, 0] },
          { at: 1.2, rotate: [0, -4, 0] },
          { at: 1.75, rotate: [0, -24, 0] },
        ],
      },
      {
        id: 'fan',
        parent: 'tail',
        pivot: [0, 10, -15],
        boxes: [
          [-1, 7, -20, 2, 7, 5, red],
          [-1, 9, -20, 2, 3, 3, peach],
          [-1, 9, -21, 2, 3, 1, coral],
          [-1, 13, -22, 2, 3, 5, coral],
          [-1, 15, -24, 2, 3, 4, peach],
          [-1, 17, -25, 2, 2, 3, white],
          [-1, 5, -22, 2, 3, 5, coral],
          [-1, 3, -24, 2, 3, 4, peach],
          [-1, 2, -25, 2, 2, 3, white],
        ],
        keys: [
          { at: 0, rotate: [0, -16, 0] },
          { at: 0.75, rotate: [0, 28, 0] },
          { at: 1.2, rotate: [0, 16, 0] },
          { at: 1.95, rotate: [0, -28, 0] },
        ],
      },
    ],
  });
}

function mill(): Design {
  const tower: Block[] = [
    [-8, 0, -8, 16, 2, 16, 'dark'],
    [-7, 2, -7, 14, 19, 14, 'base'],
    [-6, 21, -6, 12, 8, 12, 'light'],
    [-7, 19, -7, 14, 2, 14, 'accent'],
    [-8, 18, -8, 16, 1, 16, 'wood'],
    [-8, 3, -8, 16, 1, 16, 'wood'],
    [-8, 27, -8, 16, 2, 16, 'dark'],
    [-7, 29, -7, 14, 2, 14, 'trim'],
    [-5, 31, -5, 10, 2, 10, 'trim'],
    [-3, 33, -3, 6, 2, 6, 'trim'],
    [-1, 35, -1, 2, 3, 2, 'accent'],
    [-3, 2, 7, 6, 10, 1, 'dark'],
    [-2, 2, 8, 4, 8, 1, 'wood'],
    [1, 6, 9, 1, 1, 1, 'accent'],
    [-2, 12, 7, 4, 4, 1, 'trim'],
    [-1, 13, 8, 2, 2, 1, 'glow'],
    [-2, 21, 6, 4, 4, 3, 'wood'],
    [-2, 22, 9, 4, 2, 2, 'metal'],
  ];
  const rotor: Block[] = [
    [-2, 21, 10, 4, 4, 3, 'dark'],
    [-1, 22, 13, 2, 2, 1, 'accent'],
  ];
  for (const s of [-1, 1]) {
    tower.push(
      [s > 0 ? 7 : -8, 9, -2, 1, 6, 4, 'dark'],
      [s > 0 ? 8 : -9, 10, -1, 1, 4, 2, 'glass'],
      [s > 0 ? 8 : -9, 12, -1, 1, 1, 2, 'light'],
      [s > 0 ? 8 : -9, 8, -3, 1, 1, 6, 'wood'],
      [s > 0 ? 6 : -7, 4, 6, 1, 15, 1, 'wood'],
      [s > 0 ? 6 : -7, 4, -7, 1, 15, 1, 'wood'],
      [s > 0 ? 4 : -5, 21, 5, 1, 6, 1, 'wood'],
      [s > 0 ? 5 : -6, 6, 7, 1, 2, 1, 'glow'],
      [s > 0 ? 5 : -6, 8, 7, 1, 1, 1, 'dark'],
    );
    for (const [x, y, w, h, c] of [
      [-1, 1, 2, 15, 'wood'],
      [-5, 5, 4, 10, 'light'],
      [-5, 13, 4, 2, 'trim'],
      [-5, 6, 4, 1, 'accent'],
    ] as const) {
      rotor.push(
        [s > 0 ? x : -x - w, 23 + (s > 0 ? y : -y - h), 11, w, h, 1, c],
        [s > 0 ? y : -y - h, 23 + (s > 0 ? -x - w : x), 11, h, w, 1, c],
      );
    }
  }
  const keys: Pose[] = [0, 1, 2, 3].map((i) => ({ at: i * 1.25, rotate: [0, 0, i * 90] }));
  return readDesign({
    id: 'windmill',
    name: 'Breeze mill',
    finish: 'Coast',
    duration: 5,
    unit: 8,
    parts: [
      { id: 'tower', pivot: [0, 0, 0], boxes: tower },
      { id: 'sails', parent: 'tower', pivot: [0, 23, 11], boxes: rotor, keys },
    ],
  });
}

export function example(name: Example): Design {
  if (name === 'koi') return koi();
  if (name === 'mill') return mill();
  return readDesign({
    id: 'new-model',
    name: 'My model',
    unit: 8,
    parts: [{ id: 'body', pivot: [0, 4, 0], boxes: [[-4, 0, -4, 8, 8, 8, 'trim']] }],
  });
}
