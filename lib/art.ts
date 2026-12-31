// Every picture in the game is painted here, on canvas, so there are no image
// assets to load. Shapes are built from many translucent layers to get a
// watercolour look.

export type Rng = () => number;

/** Small seeded generator, so the artwork is the same on every visit. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return { canvas, ctx: canvas.getContext("2d")! };
}

function softBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rgb: string,
  alpha: number,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const GRAPE_TONES = [
  { light: "#eef4cd", mid: "#c9dc96", deep: "#93b06a", rim: "104,132,72" },
  { light: "#f1f2b8", mid: "#d5da76", deep: "#a5ae4b", rim: "124,132,52" },
  { light: "#e3f0d6", mid: "#b3d0a0", deep: "#7fa674", rim: "84,122,84" },
  { light: "#ecf3c0", mid: "#bfd57f", deep: "#8bab54", rim: "98,128,58" },
];

const GRAPE_SPRITE = 256;
/** Grape radius as a fraction of its sprite's width. */
const GRAPE_FILL = 0.47;

function paintGrape(seed: number): HTMLCanvasElement {
  const rand = rng(seed);
  const { canvas, ctx } = makeCanvas(GRAPE_SPRITE, GRAPE_SPRITE);
  const tone = GRAPE_TONES[seed % GRAPE_TONES.length];
  const c = GRAPE_SPRITE / 2;
  const r = GRAPE_SPRITE * GRAPE_FILL;

  const outline = new Path2D();
  const phase = rand() * 6;
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const rr = r * (0.985 + 0.012 * Math.sin(a * 3 + phase));
    outline.lineTo(c + Math.cos(a) * rr * 0.97, c + Math.sin(a) * rr);
  }
  outline.closePath();

  ctx.save();
  ctx.clip(outline);
  const base = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.05, c, c, r * 1.05);
  base.addColorStop(0, tone.light);
  base.addColorStop(0.55, tone.mid);
  base.addColorStop(1, tone.deep);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, GRAPE_SPRITE, GRAPE_SPRITE);

  // Pigment pooling
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r;
    softBlob(
      ctx,
      c + Math.cos(a) * d,
      c + Math.sin(a) * d,
      r * (0.14 + rand() * 0.34),
      rand() > 0.5 ? "255,255,232" : tone.rim,
      0.07 + rand() * 0.13,
    );
  }
  // Light passing through the lower edge
  softBlob(ctx, c + r * 0.3, c + r * 0.55, r * 0.55, "250,252,205", 0.5);
  // Highlights
  softBlob(ctx, c - r * 0.36, c - r * 0.42, r * 0.42, "255,255,255", 0.85);
  ctx.fillStyle = "rgba(255,255,255,.75)";
  ctx.beginPath();
  ctx.ellipse(c - r * 0.42, c - r * 0.5, r * 0.13, r * 0.075, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Uneven darker edge, like dried paint
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = `rgba(${tone.rim},${0.16 + rand() * 0.14})`;
    ctx.lineWidth = 1.5 + rand() * 3.5;
    ctx.stroke(outline);
  }
  return canvas;
}

function leafPath(size: number, rand: Rng) {
  // Five pointed lobes, tip towards +y and stem at the origin's top side.
  const lobes = [
    { a: 0, l: 1, w: 0.62 },
    { a: 0.95, l: 0.86, w: 0.55 },
    { a: -0.95, l: 0.86, w: 0.55 },
    { a: 1.95, l: 0.6, w: 0.6 },
    { a: -1.95, l: 0.6, w: 0.6 },
  ].map((o) => ({ ...o, a: o.a + (rand() - 0.5) * 0.12, l: o.l * (0.93 + rand() * 0.14) }));
  const path = new Path2D();
  const steps = 150;
  for (let i = 0; i <= steps; i++) {
    const t = -2.75 + (i / steps) * 5.5;
    let rr = 0.34;
    for (const o of lobes) {
      rr = Math.max(rr, o.l * (1 - (Math.abs(t - o.a) / o.w) * 0.55));
    }
    rr += (i % 6 < 3 ? i % 6 : 6 - (i % 6)) * 0.018 - 0.02;
    path.lineTo(Math.sin(t) * rr * size, Math.cos(t) * rr * size);
  }
  path.lineTo(0, -size * 0.08);
  path.closePath();
  return { path, lobes };
}

const LEAF_TONES = [
  ["#a9c765", "#5e8f3f", "#38692f"],
  ["#bcd27a", "#76a047", "#477a35"],
  ["#93b95a", "#4b8039", "#2c5a2c"],
];

const LEAF_SPRITE = 300;
/** Leaf length (stem to tip) as a fraction of its sprite's width. */
const LEAF_FILL = 0.48;

function paintLeaf(seed: number): HTMLCanvasElement {
  const rand = rng(seed * 97 + 5);
  const { canvas, ctx } = makeCanvas(LEAF_SPRITE, LEAF_SPRITE);
  const size = LEAF_SPRITE * LEAF_FILL;
  const tone = LEAF_TONES[seed % LEAF_TONES.length];
  ctx.translate(LEAF_SPRITE / 2, LEAF_SPRITE * 0.4);
  const { path, lobes } = leafPath(size, rand);

  ctx.save();
  ctx.clip(path);
  const g = ctx.createLinearGradient(-size * 0.6, -size * 0.4, size * 0.5, size);
  g.addColorStop(0, tone[2]);
  g.addColorStop(0.5, tone[1]);
  g.addColorStop(1, tone[0]);
  ctx.fillStyle = g;
  ctx.fillRect(-size * 1.2, -size * 1.2, size * 2.4, size * 2.4);
  for (let i = 0; i < 28; i++) {
    softBlob(
      ctx,
      (rand() - 0.5) * size * 1.8,
      (rand() - 0.35) * size * 1.6,
      size * (0.12 + rand() * 0.3),
      rand() > 0.5 ? "226,238,150" : "32,74,36",
      0.1 + rand() * 0.18,
    );
  }
  ctx.lineCap = "round";
  for (const o of lobes) {
    const dx = Math.sin(o.a);
    const dy = Math.cos(o.a);
    ctx.strokeStyle = "rgba(232,242,182,.6)";
    ctx.lineWidth = size * 0.018;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * o.l * size * 0.92, dy * o.l * size * 0.92);
    ctx.stroke();
    ctx.lineWidth = size * 0.009;
    for (let k = 1; k <= 3; k++) {
      const p = (k / 4.2) * o.l * size;
      for (const side of [-1, 1]) {
        const b = o.a + side * 0.65;
        ctx.beginPath();
        ctx.moveTo(dx * p, dy * p);
        ctx.lineTo(dx * p + Math.sin(b) * size * 0.2, dy * p + Math.cos(b) * size * 0.2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(38,78,36,.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke(path);
  return canvas;
}

const SPLAT_SPRITE = 220;

function paintSplat(seed: number): HTMLCanvasElement {
  const rand = rng(seed * 31 + 11);
  const { canvas, ctx } = makeCanvas(SPLAT_SPRITE, SPLAT_SPRITE);
  const c = SPLAT_SPRITE / 2;
  const rgb = ["158,196,84", "128,186,112", "186,208,72", "142,190,96"][seed % 4];
  const spikes = 22 + Math.floor(rand() * 10);

  for (let layer = 0; layer < 3; layer++) {
    const base = SPLAT_SPRITE * (0.29 - layer * 0.025);
    ctx.fillStyle = `rgba(${rgb},${0.34 + layer * 0.08})`;
    ctx.beginPath();
    const pts: [number, number][] = [];
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const rr = base * (i % 2 ? 0.9 + rand() * 0.06 : 1 + rand() * rand() * 0.42);
      pts.push([c + Math.cos(a) * rr, c + Math.sin(a) * rr]);
    }
    const last = pts[pts.length - 1];
    ctx.moveTo((last[0] + pts[0][0]) / 2, (last[1] + pts[0][1]) / 2);
    pts.forEach((p, i) => {
      const n = pts[(i + 1) % pts.length];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2);
    });
    ctx.fill();
  }
  softBlob(ctx, c - 14, c - 18, 44, "246,252,206", 0.5);
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = SPLAT_SPRITE * (0.36 + rand() * 0.1);
    ctx.fillStyle = `rgba(${rgb},.6)`;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 1.5 + rand() * 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

export type Sprites = {
  grapes: HTMLCanvasElement[];
  leaves: HTMLCanvasElement[];
  splats: HTMLCanvasElement[];
};

export function paintSprites(): Sprites {
  const eight = Array.from({ length: 8 }, (_, i) => i);
  return {
    grapes: eight.map((i) => paintGrape(i)),
    leaves: eight.slice(0, 6).map((i) => paintLeaf(i)),
    splats: eight.map((i) => paintSplat(i)),
  };
}

export function drawGrape(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  r: number,
  rotation = 0,
  squash = 1,
) {
  if (r <= 0.2) return;
  const size = r / GRAPE_FILL;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(1 / Math.sqrt(squash), squash);
  ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function drawLeaf(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  length: number,
  rotation: number,
) {
  const size = length / LEAF_FILL;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.drawImage(sprite, -size / 2, -size * 0.4, size, size);
  ctx.restore();
}

/** The twelve places in the bunch, in units of one grape radius. */
export const BUNCH: { x: number; y: number }[] = [
  ...[-1.8, 0, 1.8].map((x) => ({ x, y: 0 })),
  ...[-2.7, -0.9, 0.9, 2.7].map((x) => ({ x, y: 1.62 })),
  ...[-1.8, 0, 1.8].map((x) => ({ x, y: 3.24 })),
  ...[-0.9, 0.9].map((x) => ({ x, y: 4.86 })),
];

/** `fullness[i]` is 1 while grape i is on the bunch and 0 once it is eaten. */
export function drawBunch(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  x: number,
  y: number,
  r: number,
  fullness: number[],
  sway: number,
) {
  ctx.save();
  ctx.translate(x, y - r * 2.2);
  ctx.rotate(sway);
  ctx.translate(0, r * 2.2);

  ctx.lineCap = "round";
  ctx.strokeStyle = "#7d8f4d";
  ctx.lineWidth = r * 0.13;
  for (const p of BUNCH) {
    ctx.beginPath();
    ctx.moveTo(0, Math.max(-r * 1.2, (p.y - 1.9) * r));
    ctx.quadraticCurveTo(p.x * r * 0.3, (p.y - 1) * r, p.x * r * 0.8, (p.y - 0.3) * r);
    ctx.stroke();
  }
  ctx.lineWidth = r * 0.2;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.4);
  ctx.lineTo(0, r * 3.6);
  ctx.stroke();

  drawLeaf(ctx, sprites.leaves[2], -r * 0.3, -r * 1.2, r * 2.9, 1.25);
  drawLeaf(ctx, sprites.leaves[1], r * 0.3, -r * 1.2, r * 2.9, -1.25);
  drawLeaf(ctx, sprites.leaves[0], -r * 0.2, -r * 1.3, r * 2.1, 2.25);
  drawLeaf(ctx, sprites.leaves[4], r * 0.2, -r * 1.3, r * 2.1, -2.25);

  ctx.strokeStyle = "#7a6a41";
  ctx.lineWidth = r * 0.3;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.2);
  ctx.quadraticCurveTo(r * 0.05, -r * 2.2, -r * 0.35, -r * 3.1);
  ctx.stroke();

  BUNCH.forEach((p, i) => {
    drawGrape(ctx, sprites.grapes[(i * 5 + 1) % 8], p.x * r, p.y * r, r * 1.04 * fullness[i]);
  });
  ctx.restore();
}

/** Leaves hanging from the top edge, thickest in the two corners. */
export function paintGarland(sprites: Sprites, w: number, h: number, dpr: number) {
  const rand = rng(2027);
  const height = Math.min(h * 0.24, 190);
  const { canvas, ctx } = makeCanvas(w * dpr, height * dpr);
  ctx.scale(dpr, dpr);
  const reach = Math.min(w * 0.33, 430);
  const leaf = Math.min(h * 0.085, w * 0.12, 74);
  const spacing = leaf * 0.42;
  for (const side of [0, 1]) {
    const n = Math.ceil(reach / spacing);
    for (let i = n; i >= 0; i--) {
      const d = i * spacing;
      const depth = 1 - d / reach;
      const x = side ? w - d : d;
      const rows = depth > 0.55 ? 2 : 1;
      for (let k = rows - 1; k >= 0; k--) {
        drawLeaf(
          ctx,
          sprites.leaves[Math.floor(rand() * sprites.leaves.length)],
          x + (rand() - 0.5) * spacing,
          -leaf * 0.2 + k * leaf * (0.35 + depth * 0.35),
          leaf * (0.62 + depth * 0.35 + rand() * 0.25),
          (rand() - 0.5) * 1.1,
        );
      }
    }
  }
  return canvas;
}

export type Frame = { x: number; y: number; w: number; h: number };

/** White paper with a rough, brushed opening that the camera shows through. */
export function paintPaper(w: number, h: number, frame: Frame, dpr: number) {
  const rand = rng(12);
  const { canvas, ctx } = makeCanvas(w * dpr, h * dpr);
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#fdfdfa";
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = "destination-out";
  const layers = 7;
  const depth = Math.min(26, w * 0.025);
  for (let layer = 0; layer < layers; layer++) {
    const inset = (layer / layers) * depth;
    ctx.fillStyle = `rgba(0,0,0,${layer === layers - 1 ? 1 : 0.24})`;
    const l = frame.x + inset;
    const t = frame.y + inset;
    const r = frame.x + frame.w - inset;
    const b = frame.y + frame.h - inset;
    const phase = rand() * 10;
    const rough = (p: number) =>
      Math.sin(p * 0.013 + phase) * depth * 0.22 +
      Math.sin(p * 0.05 + phase * 2) * depth * 0.1 +
      (rand() - 0.5) * depth * 0.2;
    ctx.beginPath();
    for (let x = l; x < r; x += 9) ctx.lineTo(x, t + rough(x));
    for (let y = t; y < b; y += 9) ctx.lineTo(r + rough(y), y);
    for (let x = r; x > l; x -= 9) ctx.lineTo(x, b + rough(x));
    for (let y = b; y > t; y -= 9) ctx.lineTo(l + rough(y), y);
    ctx.closePath();
    ctx.fill();
  }

  // Dry-brush streaks across the top and bottom edges
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    const top = i % 2 === 0;
    const y = top
      ? frame.y + rand() * depth * 1.1
      : frame.y + frame.h - rand() * depth * 1.3;
    const x = frame.x + rand() * frame.w * 0.8;
    const len = frame.w * (0.08 + rand() * 0.22);
    ctx.strokeStyle = `rgba(253,253,250,${0.15 + rand() * 0.35})`;
    ctx.lineWidth = 1 + rand() * 7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y + (rand() - 0.5) * 8, x + len, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }
  return canvas;
}
