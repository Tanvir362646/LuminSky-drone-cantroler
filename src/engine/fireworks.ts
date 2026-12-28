export const FIREWORK_START = 7.0;
export const T_FACE_FORMED = 18.2;

const PALETTE: Array<[number, number, number]> = [
  [1.0, 90 / 255, 160 / 255],
  [1.0, 210 / 255, 80 / 255],
  [90 / 255, 1.0, 160 / 255],
  [80 / 255, 200 / 255, 1.0],
  [190 / 255, 110 / 255, 1.0],
  [1.0, 140 / 255, 60 / 255],
];

class SeededRng {
  private s: number;
  constructor(seed: number) {
    this.s = (seed | 0) || 1;
  }
  next(): number {
    let x = this.s;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x;
    return ((x >>> 0) % 1000000) / 1000000;
  }
  uniform(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(max: number): number {
    return Math.floor(this.next() * max);
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxlife: number;
  g: number;
  r: number;
  gCol: number;
  b: number;
}

export class FireworksSystem {
  private W: number;
  private H: number;
  private U: number;
  private rng: SeededRng;
  private particles: Particle[] = [];
  private nextT = FIREWORK_START;

  constructor(W: number, H: number, seed: number, U: number) {
    this.W = W;
    this.H = H;
    this.U = U;
    this.rng = new SeededRng(seed);
  }

  resize(W: number, H: number, U: number) {
    this.W = W;
    this.H = H;
    this.U = U;
  }

  reset(seed = 8) {
    this.particles = [];
    this.nextT = FIREWORK_START;
    this.rng = new SeededRng(seed);
  }

  private burst(cx: number, cy: number) {
    const r = this.rng;
    const W = this.U;
    const kinds = ["peony", "ring", "willow", "peony"] as const;
    const kind = kinds[r.int(kinds.length)];
    const baseCol = PALETTE[r.int(PALETTE.length)];
    const s0 = W * r.uniform(0.17, 0.26);

    if (kind === "ring") {
      const n = 110;
      const tilt = r.uniform(0.35, 1.0);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * s0,
          vy: Math.sin(a) * s0 * tilt,
          life: 1.5,
          maxlife: 1.5,
          g: W * 0.05,
          r: baseCol[0],
          gCol: baseCol[1],
          b: baseCol[2],
        });
      }
    } else if (kind === "willow") {
      const n = 170;
      for (let i = 0; i < n; i++) {
        const a = r.uniform(0, Math.PI * 2);
        const sp = s0 * r.uniform(0.3, 1.0);
        const life = r.uniform(2.2, 3.4);
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life,
          maxlife: life,
          g: W * 0.16,
          r: 1.0,
          gCol: 0.78,
          b: 0.35,
        });
      }
    } else {
      const n = 230;
      for (let i = 0; i < n; i++) {
        const a = r.uniform(0, Math.PI * 2);
        const sp = s0 * r.uniform(0.82, 1.0);
        const life = r.uniform(1.4, 2.1);
        const isSparkle = r.next() < 0.25;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life,
          maxlife: life,
          g: W * 0.07,
          r: isSparkle ? 1.0 : baseCol[0],
          gCol: isSparkle ? 1.0 : baseCol[1],
          b: isSparkle ? 1.0 : baseCol[2],
        });
      }
    }
  }

  update(t: number, dt: number) {
    if (t < FIREWORK_START) {
      if (this.particles.length > 0) this.particles.length = 0;
      this.nextT = FIREWORK_START;
      return;
    }

    // Prevent runaway backlog if user scrubs forward far
    if (t - this.nextT > 4.0) {
      this.nextT = t - 0.1;
    }

    while (t >= this.nextT) {
      const zone = this.rng.next();
      let fx: number;
      if (zone < 0.38) fx = this.rng.uniform(0.08, 0.3);
      else if (zone < 0.76) fx = this.rng.uniform(0.7, 0.92);
      else fx = this.rng.uniform(0.3, 0.7);
      const fy =
        fx > 0.3 && fx < 0.7
          ? this.rng.uniform(0.07, 0.2)
          : this.rng.uniform(0.08, 0.42);
      this.burst(fx * this.W, fy * this.H);
      this.nextT +=
        t < T_FACE_FORMED ? this.rng.uniform(0.7, 1.7) : this.rng.uniform(0.9, 1.9);
    }

    if (this.particles.length === 0 || dt <= 0) return;

    const drag = Math.exp(-1.7 * dt);
    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.vx *= drag;
      p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life > 0) {
        this.particles[writeIdx++] = p;
      }
    }
    this.particles.length = writeIdx;
  }

  drawToBuffer(buf: Uint8ClampedArray, W: number, H: number, rad: number) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const f =
        Math.pow(Math.min(1, Math.max(0, p.life / p.maxlife)), 0.6) *
        (0.75 + 0.25 * Math.random());
      const r = Math.min(255, (p.r * f * 255) | 0);
      const g = Math.min(255, (p.gCol * f * 255) | 0);
      const b = Math.min(255, (p.b * f * 255) | 0);
      const ix = p.x | 0;
      const iy = p.y | 0;
      if (ix <= rad || ix >= W - rad - 1 || iy <= rad || iy >= H - rad - 1) continue;

      if (rad > 0) {
        const dr = r >> 1;
        const dg = g >> 1;
        const db = b >> 1;
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (dx * dx + dy * dy <= rad * rad + 1) {
              const idx = ((iy + dy) * W + (ix + dx)) * 4;
              if (dr > buf[idx]) buf[idx] = dr;
              if (dg > buf[idx + 1]) buf[idx + 1] = dg;
              if (db > buf[idx + 2]) buf[idx + 2] = db;
              buf[idx + 3] = 255;
            }
          }
        }
      }
      const cIdx = (iy * W + ix) * 4;
      buf[cIdx] = r;
      buf[cIdx + 1] = g;
      buf[cIdx + 2] = b;
      buf[cIdx + 3] = 255;
    }
  }
}
