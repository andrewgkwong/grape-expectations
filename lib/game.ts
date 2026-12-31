import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import {
  drawBunch,
  drawGrape,
  paintGarland,
  paintPaper,
  paintSprites,
  type Frame,
  type Sprites,
} from "./art";
import { readMouth, type Mouth } from "./face";
import { playPop } from "./sound";

export const GRAPES_TO_EAT = 12;
export const ROUND_SECONDS = 60;

// Mouth opening as a share of face height: about 0.01 closed, 0.19 wide open.
// Closing has its own lower limit so the mouth doesn't flicker between states.
// That limit is more forgiving after a wide bite, because people often stop
// with their lips slightly apart.
const OPEN_AT = 0.055;
const closedAt = (widest: number) => Math.max(0.03, Math.min(0.048, widest * 0.35));

const COUNTDOWN_SECONDS = 3;
const MAX_FALLING = 9;
/** A grape stays in the mouth at least this long, so the snap can be seen. */
const MIN_HOLD = 0.14;
/** How long tracking may drop out before the mouth counts as gone. */
const LOST_FACE_AFTER = 0.5;

export type Phase = "landing" | "countdown" | "playing" | "won" | "lost";

export type Hud = {
  phase: Phase;
  countdown: number;
  secondsLeft: number;
  eaten: number;
  faceVisible: boolean;
};

type Grape = {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  phase: number;
  spin: number;
  rotation: number;
  sprite: number;
};
type Drop = { x: number; y: number; vx: number; vy: number; r: number; life: number; color: string };
type Splat = { x: number; y: number; size: number; rotation: number; sprite: number; age: number };

const ease = (from: number, to: number, rate: number, dt: number) =>
  to + (from - to) * Math.exp(-rate * dt);
const between = (a: number, b: number) => a + Math.random() * (b - a);

export class GrapeGame {
  private ctx: CanvasRenderingContext2D;
  private sprites: Sprites;
  private paper!: HTMLCanvasElement;
  private garland!: HTMLCanvasElement;
  private frame!: Frame;
  private w = 0;
  private h = 0;
  private dpr = 1;

  private phase: Phase = "landing";
  private countdown = COUNTDOWN_SECONDS;
  private left = ROUND_SECONDS;
  private eaten = 0;

  private tracker: FaceLandmarker | null = null;
  private mouth: Mouth | null = null;
  private mouthOpen = false;
  private widest = 0;
  private sinceFace = 99;
  private lastVideoTime = -1;

  private falling: Grape[] = [];
  private held: { grape: Grape; time: number } | null = null;
  private drops: Drop[] = [];
  private splats: Splat[] = [];
  private nextGrape = 0;

  /** 0 on the landing page, 1 once the camera view is showing. */
  private reveal = 0;
  private fullness: number[] = Array(GRAPES_TO_EAT).fill(1);
  private clock = 0;
  private lastFrame = 0;
  private raf = 0;
  private lastHud = "";

  constructor(
    private canvas: HTMLCanvasElement,
    private video: HTMLVideoElement,
    private onHud: (hud: Hud) => void,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.sprites = paintSprites();
    this.resize();
    window.addEventListener("resize", this.resize);
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
  }

  start(tracker: FaceLandmarker) {
    this.tracker = tracker;
    this.lastVideoTime = -1;
    this.clearRound();
    this.phase = "countdown";
  }

  toLanding() {
    this.tracker = null;
    this.mouth = null;
    this.clearRound();
    this.phase = "landing";
  }

  private clearRound() {
    this.countdown = COUNTDOWN_SECONDS;
    this.left = ROUND_SECONDS;
    this.eaten = 0;
    this.falling = [];
    this.held = null;
    this.drops = [];
    this.splats = [];
    this.nextGrape = 0;
    this.mouthOpen = false;
  }

  private resize = () => {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    const side = Math.max(6, this.w * 0.012);
    const top = Math.max(64, this.h * 0.12);
    this.frame = { x: side, y: top, w: this.w - side * 2, h: this.h - top - Math.max(14, this.h * 0.03) };
    this.paper = paintPaper(this.w, this.h, this.frame, this.dpr);
    this.garland = paintGarland(this.sprites, this.w, this.h, this.dpr);
  };

  /** Where the whole video lands on screen when it covers the frame. */
  private videoRect() {
    const vw = this.video.videoWidth || 16;
    const vh = this.video.videoHeight || 9;
    const scale = Math.max(this.frame.w / vw, this.frame.h / vh);
    const w = vw * scale;
    const h = vh * scale;
    return {
      x: this.frame.x + (this.frame.w - w) / 2,
      y: this.frame.y + (this.frame.h - h) / 2,
      w,
      h,
    };
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    // The cap also pauses the round while the tab is in the background.
    const dt = Math.min(0.25, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    this.clock += dt;
    this.track(now, dt);
    this.update(dt);
    this.draw();
    this.reportHud();
  };

  private track(now: number, dt: number) {
    this.sinceFace += dt;
    const { video, tracker } = this;
    if (tracker && video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime;
      const face = tracker.detectForVideo(video, now).faceLandmarks[0];
      if (face) {
        const rect = this.videoRect();
        this.mouth = readMouth(face, (p) => ({
          x: rect.x + (1 - p.x) * rect.w, // mirrored, like a selfie
          y: rect.y + p.y * rect.h,
        }));
        const { openness } = this.mouth;
        this.mouthOpen = openness > (this.mouthOpen ? closedAt(this.widest) : OPEN_AT);
        this.widest = this.mouthOpen ? Math.max(this.widest, openness) : 0;
        this.sinceFace = 0;
      }
    }
    if (this.sinceFace > LOST_FACE_AFTER) {
      this.mouth = null;
      this.mouthOpen = false;
    }
  }

  private update(dt: number) {
    this.reveal = ease(this.reveal, this.phase === "landing" ? 0 : 1, 5, dt);
    // The bunch empties from the bottom up.
    this.fullness = this.fullness.map((f, i) =>
      ease(f, i < GRAPES_TO_EAT - this.eaten ? 1 : 0, 9, dt),
    );

    if (this.phase === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= 0) this.phase = "playing";
    } else if (this.phase === "playing") {
      this.left = Math.max(0, this.left - dt);
      this.spawn(dt);
      this.eat(dt);
      if (this.eaten >= GRAPES_TO_EAT) this.phase = "won";
      else if (this.left <= 0) this.phase = "lost";
    }

    const over = this.phase === "won" || this.phase === "lost";
    if (over && this.held) {
      this.falling.push(this.held.grape);
      this.held = null;
    }

    for (const g of this.falling) {
      g.y += g.speed * dt;
      g.x += Math.cos(this.clock * 1.6 + g.phase) * g.sway * dt;
      g.rotation += g.spin * dt;
    }
    this.falling = this.falling.filter((g) => g.y - g.r < this.h);

    for (const d of this.drops) {
      d.vy += this.h * 1.5 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt;
    }
    this.drops = this.drops.filter((d) => d.life > 0);

    for (const s of this.splats) s.age += dt;
    this.splats = this.splats.filter((s) => s.age < 12);
  }

  private spawn(dt: number) {
    this.nextGrape -= dt;
    if (this.nextGrape > 0 || this.falling.length >= MAX_FALLING) return;
    this.nextGrape = between(0.55, 1.15);
    const { frame } = this;
    const r = Math.min(46, Math.max(24, Math.min(frame.w, frame.h) * 0.05)) * between(0.88, 1.12);
    this.falling.push({
      // Averaging two random numbers favours the middle, where players sit.
      x: frame.x + frame.w * between(0.08, 0.92) * 0.5 + frame.w * between(0.08, 0.92) * 0.5,
      y: -r,
      r,
      speed: this.h * between(0.2, 0.34),
      sway: between(6, 26),
      phase: between(0, 6),
      spin: between(-0.8, 0.8),
      rotation: between(-0.5, 0.5),
      sprite: Math.floor(Math.random() * this.sprites.grapes.length),
    });
  }

  private eat(dt: number) {
    const { mouth } = this;
    if (this.held) {
      const { grape } = this.held;
      this.held.time += dt;
      if (!mouth) {
        // The player left the picture: let the grape drop again.
        this.falling.push(grape);
        this.held = null;
        return;
      }
      grape.x = ease(grape.x, mouth.x, 30, dt);
      grape.y = ease(grape.y, mouth.y, 30, dt);
      grape.rotation = ease(grape.rotation, 0, 12, dt);
      const fit = Math.max(14, mouth.width * 0.4, Math.min(mouth.gap * 0.62, mouth.width * 0.6));
      grape.r = ease(grape.r, fit, 16, dt);
      if (!this.mouthOpen && this.held.time >= MIN_HOLD) this.pop(mouth);
      return;
    }

    if (!mouth || !this.mouthOpen) return;
    let best: Grape | null = null;
    let bestDistance = Infinity;
    for (const g of this.falling) {
      const d = Math.hypot(g.x - mouth.x, g.y - mouth.y);
      if (d < mouth.width * 0.55 + g.r && d < bestDistance) {
        best = g;
        bestDistance = d;
      }
    }
    if (best) {
      this.falling = this.falling.filter((g) => g !== best);
      this.held = { grape: best, time: 0 };
    }
  }

  private pop(mouth: Mouth) {
    this.held = null;
    this.eaten += 1;
    playPop(this.eaten);

    const power = Math.max(mouth.width, 40);
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = power * between(1.2, 6);
      this.drops.push({
        x: mouth.x + Math.cos(a) * power * 0.2,
        y: mouth.y + Math.sin(a) * power * 0.12,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - power * 2,
        r: power * between(0.03, 0.12),
        life: between(0.5, 1.1),
        color: ["#c7dc7c", "#a8c95c", "#e6efb0", "#8fb965"][i % 4],
      });
    }

    // One splash of juice lands on the "lens", away from the face if it can.
    const { frame } = this;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = frame.x + frame.w * between(0.07, 0.93);
      y = frame.y + frame.h * between(0.15, 0.88);
      if (Math.hypot(x - mouth.x, y - mouth.y) > mouth.width * 3) break;
    }
    this.splats.push({
      x,
      y,
      size: Math.min(frame.w, frame.h) * between(0.16, 0.25),
      rotation: between(0, 6),
      sprite: Math.floor(Math.random() * this.sprites.splats.length),
      age: 0,
    });
  }

  private draw() {
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#fdfdfa";
    ctx.fillRect(0, 0, w, h);

    if (this.reveal > 0.01) {
      ctx.globalAlpha = this.reveal;
      if (this.video.readyState >= 2) this.drawCamera();
      ctx.globalAlpha = 1;
    }
    this.drawSplats();
    if (this.reveal > 0.01) ctx.drawImage(this.paper, 0, 0, w, h);

    for (const g of this.falling) {
      drawGrape(ctx, this.sprites.grapes[g.sprite], g.x, g.y, g.r, g.rotation);
    }
    if (this.held) {
      const { grape, time } = this.held;
      const wobble = 1 + Math.sin(time * 38) * 0.16 * Math.exp(-time * 9);
      drawGrape(ctx, this.sprites.grapes[grape.sprite], grape.x, grape.y, grape.r, grape.rotation, wobble);
    }
    for (const d of this.drops) {
      ctx.globalAlpha = Math.min(1, d.life * 2.5);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r, d.r * 0.8, d.x, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.drawImage(this.garland, 0, 0, w, this.garland.height / this.dpr);
    this.drawBunch();
  }

  private drawCamera() {
    const { ctx, frame } = this;
    const rect = this.videoRect();
    ctx.save();
    ctx.beginPath();
    ctx.rect(frame.x - 8, frame.y - 8, frame.w + 16, frame.h + 16);
    ctx.clip();
    ctx.save();
    ctx.translate(rect.x + rect.w, rect.y);
    ctx.scale(-1, 1);
    ctx.drawImage(this.video, 0, 0, rect.w, rect.h);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,250,.08)";
    ctx.fillRect(frame.x - 8, frame.y - 8, frame.w + 16, frame.h + 16);

    // Lips turn greener with every grape.
    if (this.mouth && this.eaten > 0) {
      const strength = 0.15 + 0.85 * (this.eaten / GRAPES_TO_EAT);
      ctx.beginPath();
      for (const ring of [this.mouth.outer, this.mouth.inner]) {
        ring.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
      }
      // "color" swaps the lips' red for green and keeps their shading.
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = `rgba(104,150,30,${strength})`;
      ctx.fill("evenodd");
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = `rgba(150,190,80,${strength * 0.5})`;
      ctx.fill("evenodd");
    }
    ctx.restore();
  }

  private drawSplats() {
    const { ctx } = this;
    for (const s of this.splats) {
      const grow = 1 - Math.exp(-s.age * 16);
      const size = s.size * (0.4 + 0.6 * grow);
      ctx.save();
      ctx.globalAlpha = 0.85 * Math.min(1, (12 - s.age) / 5);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      ctx.drawImage(this.sprites.splats[s.sprite], -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  private drawBunch() {
    const { w, h, reveal } = this;
    const mix = (a: number, b: number) => a + (b - a) * reveal;
    drawBunch(
      this.ctx,
      this.sprites,
      w / 2,
      mix(h * 0.18, Math.max(74, h * 0.125)),
      mix(Math.min(h * 0.056, w * 0.095), Math.min(19, Math.max(11, h * 0.019))),
      this.fullness,
      Math.sin(this.clock * 0.9) * 0.02,
    );
  }

  private reportHud() {
    const hud: Hud = {
      phase: this.phase,
      countdown: Math.max(1, Math.ceil(this.countdown)),
      secondsLeft: Math.ceil(this.left),
      eaten: this.eaten,
      faceVisible: this.mouth !== null,
    };
    const key = JSON.stringify(hud);
    if (key === this.lastHud) return;
    this.lastHud = key;
    this.onHud(hud);
  }
}
