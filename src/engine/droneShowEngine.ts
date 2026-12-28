import { FireworksSystem } from "./fireworks";
import type { PortraitPointCloud } from "./portraitBuilder";

export const TIMELINE = {
  T_LAUNCH: 3.2,
  T_VORTEX_END: 6.6,
  T_SPHERE_START: 6.6,
  T_SPHERE_FORMED: 9.6,
  T_SPHERE_END: 13.6,
  T_FACE_START: 13.6,
  T_FACE_FORMED: 18.2,
  FIREWORK_START: 7.0,
  CAM_D: 2.3,
} as const;

export type ShowStage =
  | "Launch"
  | "Vortex"
  | "Sphere Morph"
  | "Celestial Sphere"
  | "Portrait Morph"
  | "Portrait Shimmer";

export function getStageForTime(t: number): ShowStage {
  if (t < TIMELINE.T_LAUNCH) return "Launch";
  if (t < TIMELINE.T_SPHERE_START) return "Vortex";
  if (t < TIMELINE.T_SPHERE_FORMED) return "Sphere Morph";
  if (t < TIMELINE.T_FACE_START) return "Celestial Sphere";
  if (t < TIMELINE.T_FACE_FORMED) return "Portrait Morph";
  return "Portrait Shimmer";
}

function sstep(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNormal(rand: () => number): number {
  const u = Math.max(1e-7, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const h6 = ((h % 1) + 1) % 1 * 6;
  const i = Math.floor(h6) % 6;
  const f = h6 - Math.floor(h6);
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  switch (i) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

export class DroneShowEngine {
  private W = 1280;
  private H = 720;
  private U = 720;
  private rad = 1;
  private seed = 7;
  public N = 0;

  // Drone arrays
  private face = new Float32Array(0);
  private faceCol = new Float32Array(0);
  private faceBri = new Float32Array(0);
  private sph = new Float32Array(0);
  private ground = new Float32Array(0);
  private vR = new Float32Array(0);
  private vTh = new Float32Array(0);
  private vY = new Float32Array(0);
  private phase = new Float32Array(0);
  private delayLaunch = new Float32Array(0);
  private delaySphere = new Float32Array(0);
  private delayFace = new Float32Array(0);
  private arcLaunch = new Float32Array(0);
  private arcSphere = new Float32Array(0);
  private arcFace = new Float32Array(0);
  private swarmCol = new Float32Array(0);

  // Scratch per-frame arrays (zero GC)
  private pos = new Float32Array(0);
  private scrX = new Float32Array(0);
  private scrY = new Float32Array(0);
  private depthZ = new Float32Array(0);
  private colU8 = new Uint8Array(0);
  private sortIndices = new Int32Array(0);

  // Offscreen rendering layers
  private bgCanvas: HTMLCanvasElement;
  private skylineCanvas: HTMLCanvasElement;
  private layerCanvas: HTMLCanvasElement;
  private layerCtx: CanvasRenderingContext2D;
  private layerImgData: ImageData;
  private bloomCanvas1: HTMLCanvasElement;
  private bloomCtx1: CanvasRenderingContext2D;
  private bloomCanvas2: HTMLCanvasElement;
  private bloomCtx2: CanvasRenderingContext2D;

  private trailD = new Uint8ClampedArray(0);
  private trailF = new Uint8ClampedArray(0);
  private starsX = new Int32Array(0);
  private starsY = new Int32Array(0);
  private starsB = new Float32Array(0);
  private starsT = new Float32Array(0);
  private fw: FireworksSystem;

  constructor(W: number, H: number, cloud: PortraitPointCloud, seed = 7) {
    this.seed = seed;
    this.bgCanvas = document.createElement("canvas");
    this.skylineCanvas = document.createElement("canvas");
    this.layerCanvas = document.createElement("canvas");
    this.layerCtx = this.layerCanvas.getContext("2d")!;
    this.bloomCanvas1 = document.createElement("canvas");
    this.bloomCtx1 = this.bloomCanvas1.getContext("2d")!;
    this.bloomCanvas2 = document.createElement("canvas");
    this.bloomCtx2 = this.bloomCanvas2.getContext("2d")!;
    this.fw = new FireworksSystem(W, H, seed + 1, Math.min(W, (H * 9) / 16));
    this.layerImgData = this.layerCtx.createImageData(W, H);

    this.resize(W, H);
    this.setPortraitCloud(cloud);
  }

  resize(W: number, H: number) {
    this.W = Math.max(64, W | 0);
    this.H = Math.max(64, H | 0);
    this.U = Math.min(this.W, (this.H * 9) / 16);
    this.rad = Math.max(1, Math.round((this.U / 720) * 1.15));

    this.bgCanvas.width = this.W;
    this.bgCanvas.height = this.H;
    this.skylineCanvas.width = this.W;
    this.skylineCanvas.height = this.H;
    this.layerCanvas.width = this.W;
    this.layerCanvas.height = this.H;

    this.bloomCanvas1.width = Math.max(2, (this.W / 5) | 0);
    this.bloomCanvas1.height = Math.max(2, (this.H / 5) | 0);
    this.bloomCanvas2.width = Math.max(2, (this.W / 14) | 0);
    this.bloomCanvas2.height = Math.max(2, (this.H / 14) | 0);

    this.layerImgData = this.layerCtx.createImageData(this.W, this.H);
    this.trailD = new Uint8ClampedArray(this.W * this.H * 4);
    this.trailF = new Uint8ClampedArray(this.W * this.H * 4);
    this.fw.resize(this.W, this.H, this.U);
    this.buildBackgroundAndSkyline();
  }

  clearTrails() {
    this.trailD.fill(0);
    this.trailF.fill(0);
    this.fw.reset(this.seed + 1);
  }

  setPortraitCloud(cloud: PortraitPointCloud) {
    const N = cloud.count;
    this.N = N;
    const rand = mulberry32(this.seed);

    if (N === 0) {
      this.face = new Float32Array(0);
      return;
    }

    // Band-ordered sort on portrait points (lexsort by band then x)
    let minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      const y = cloud.pts[i * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const ptpY = maxY - minY + 1e-6;
    const nb = Math.max(20, Math.floor(Math.sqrt(N) * 0.8));

    const faceIdx = new Int32Array(N);
    const faceBand = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      faceIdx[i] = i;
      faceBand[i] = Math.floor(((maxY - cloud.pts[i * 3 + 1]) / ptpY) * (nb - 1e-3));
    }
    faceIdx.sort((a, b) => {
      const db = faceBand[a] - faceBand[b];
      if (db !== 0) return db;
      return cloud.pts[a * 3] - cloud.pts[b * 3];
    });

    this.face = new Float32Array(N * 3);
    this.faceCol = new Float32Array(N * 3);
    this.faceBri = new Float32Array(N);
    let fMinY = Infinity,
      fMaxY = -Infinity;
    for (let k = 0; k < N; k++) {
      const src = faceIdx[k];
      this.face[k * 3] = cloud.pts[src * 3];
      this.face[k * 3 + 1] = cloud.pts[src * 3 + 1];
      this.face[k * 3 + 2] = cloud.pts[src * 3 + 2];
      this.faceCol[k * 3] = cloud.col[src * 3];
      this.faceCol[k * 3 + 1] = cloud.col[src * 3 + 1];
      this.faceCol[k * 3 + 2] = cloud.col[src * 3 + 2];
      this.faceBri[k] = cloud.bri[src];
      if (this.face[k * 3 + 1] < fMinY) fMinY = this.face[k * 3 + 1];
      if (this.face[k * 3 + 1] > fMaxY) fMaxY = this.face[k * 3 + 1];
    }

    // Fibonacci sphere points sorted coherently by band & azimuth
    const golden = Math.PI * (1 + Math.sqrt(5));
    const rawSph = new Float32Array(N * 3);
    const sphIdx = new Int32Array(N);
    const sphBand = new Int32Array(N);
    const sphAz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const idx = i + 0.5;
      const phi = Math.acos(1 - (2 * idx) / N);
      const th = golden * idx;
      const sx = Math.sin(phi) * Math.cos(th);
      const sy = Math.cos(phi);
      const sz = Math.sin(phi) * Math.sin(th);
      rawSph[i * 3] = sx;
      rawSph[i * 3 + 1] = sy;
      rawSph[i * 3 + 2] = sz;
      sphIdx[i] = i;
      sphBand[i] = Math.floor(((1 - sy) / 2) * (nb - 1e-3));
      sphAz[i] = Math.atan2(sx, sz);
    }
    sphIdx.sort((a, b) => {
      const db = sphBand[a] - sphBand[b];
      if (db !== 0) return db;
      return sphAz[a] - sphAz[b];
    });
    this.sph = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) {
      const src = sphIdx[k];
      this.sph[k * 3] = rawSph[src * 3];
      this.sph[k * 3 + 1] = rawSph[src * 3 + 1];
      this.sph[k * 3 + 2] = rawSph[src * 3 + 2];
    }

    // Other formations
    this.ground = new Float32Array(N * 3);
    this.vR = new Float32Array(N);
    this.vTh = new Float32Array(N);
    this.vY = new Float32Array(N);
    this.phase = new Float32Array(N);
    this.delayLaunch = new Float32Array(N);
    this.delaySphere = new Float32Array(N);
    this.delayFace = new Float32Array(N);
    this.arcLaunch = new Float32Array(N * 3);
    this.arcSphere = new Float32Array(N * 3);
    this.arcFace = new Float32Array(N * 3);
    this.swarmCol = new Float32Array(N * 3);

    const fPtp = fMaxY - fMinY + 1e-6;
    for (let i = 0; i < N; i++) {
      this.ground[i * 3] = -0.5 + rand();
      this.ground[i * 3 + 1] = -0.8 + rand() * 0.02;
      this.ground[i * 3 + 2] = -0.25 + rand() * 0.75;

      let dx = randNormal(rand);
      let dy = randNormal(rand);
      let dz = randNormal(rand);
      const norm = Math.hypot(dx, dy, dz) || 1;
      const radScale = Math.cbrt(rand());
      dx = (dx / norm) * radScale * 0.52;
      dy = (dy / norm) * radScale * 0.5;
      dz = (dz / norm) * radScale * 0.36;
      this.vR[i] = Math.hypot(dx, dz);
      this.vTh[i] = Math.atan2(dz, dx);
      this.vY[i] = dy;
      this.phase[i] = rand() * Math.PI * 2;

      this.delayLaunch[i] = rand();
      this.delaySphere[i] = rand();
      const ynorm = (fMaxY - this.face[i * 3 + 1]) / fPtp;
      this.delayFace[i] = 0.72 * ynorm + 0.28 * rand();

      this.arcLaunch[i * 3] = randNormal(rand) * 0.05;
      this.arcLaunch[i * 3 + 1] = randNormal(rand) * 0.05;
      this.arcLaunch[i * 3 + 2] = randNormal(rand) * 0.05;

      this.arcSphere[i * 3] = randNormal(rand) * 0.18;
      this.arcSphere[i * 3 + 1] = randNormal(rand) * 0.18;
      this.arcSphere[i * 3 + 2] = randNormal(rand) * 0.18;

      this.arcFace[i * 3] = randNormal(rand) * 0.22;
      this.arcFace[i * 3 + 1] = randNormal(rand) * 0.22;
      this.arcFace[i * 3 + 2] = randNormal(rand) * 0.22;

      if (rand() < 0.4) {
        this.swarmCol[i * 3] = 0.8;
        this.swarmCol[i * 3 + 1] = 0.9;
        this.swarmCol[i * 3 + 2] = 1.0;
      } else {
        const [r, g, b] = hsvToRgb(rand(), 0.38, 1.0);
        this.swarmCol[i * 3] = r;
        this.swarmCol[i * 3 + 1] = g;
        this.swarmCol[i * 3 + 2] = b;
      }
    }

    this.pos = new Float32Array(N * 3);
    this.scrX = new Float32Array(N);
    this.scrY = new Float32Array(N);
    this.depthZ = new Float32Array(N);
    this.colU8 = new Uint8Array(N * 3);
    this.sortIndices = new Int32Array(N);
  }

  private buildBackgroundAndSkyline() {
    const { W, H } = this;
    const rand = mulberry32(this.seed + 99);

    // Night sky gradient + subtle vignette
    const bgCtx = this.bgCanvas.getContext("2d")!;
    const bgData = bgCtx.createImageData(W, H);
    const d = bgData.data;
    for (let y = 0; y < H; y++) {
      const fy = y / Math.max(1, H - 1);
      let r: number, g: number, b: number;
      if (fy < 0.6) {
        const u = fy / 0.6;
        r = 3 + (8 - 3) * u;
        g = 4 + (7 - 4) * u;
        b = 12 + (24 - 12) * u;
      } else {
        const u = Math.pow(Math.min(1, (fy - 0.6) / 0.4), 1.6);
        r = 8 + (34 - 8) * u;
        g = 7 + (14 - 7) * u;
        b = 24 + (58 - 24) * u;
      }
      const yy = (fy * 2 - 1) ** 2;
      for (let x = 0; x < W; x++) {
        const xx = ((x / Math.max(1, W - 1)) * 2 - 1) ** 2;
        const vig = 1 - 0.35 * Math.min(1, Math.max(0, xx + yy - 0.4));
        const idx = (y * W + x) * 4;
        d[idx] = (r * vig) | 0;
        d[idx + 1] = (g * vig) | 0;
        d[idx + 2] = (b * vig) | 0;
        d[idx + 3] = 255;
      }
    }
    bgCtx.putImageData(bgData, 0, 0);

    // City skyline
    const skyCtx = this.skylineCanvas.getContext("2d")!;
    skyCtx.clearRect(0, 0, W, H);
    const base = Math.floor(H * 0.965);
    let x = 0;
    const winSize = Math.max(1, Math.floor(W / 360));
    const stepY = Math.max(6, Math.floor(H * 0.008));
    const stepX = Math.max(6, Math.floor(W * 0.012));

    while (x < W) {
      const bw = Math.floor((0.035 + rand() * 0.055) * W);
      const bh = Math.floor((0.012 + rand() * 0.043) * H);
      skyCtx.fillStyle = "#020206";
      skyCtx.fillRect(x, base - bh, bw, H - base + bh);
      skyCtx.fillStyle = "rgba(255, 200, 120, 0.74)";
      for (let wy = base - bh + 6; wy < base - 4; wy += stepY) {
        for (let wx = x + 4; wx < x + bw - 4; wx += stepX) {
          if (rand() < 0.12) {
            skyCtx.fillRect(wx, wy, winSize, winSize);
          }
        }
      }
      x += bw + Math.floor(rand() * 0.01 * W);
    }
    skyCtx.fillStyle = "#020206";
    skyCtx.fillRect(0, base + Math.floor(H * 0.012), W, H);

    // Stars
    const nStars = Math.max(30, Math.floor((W * H) / 5200));
    this.starsX = new Int32Array(nStars);
    this.starsY = new Int32Array(nStars);
    this.starsB = new Float32Array(nStars);
    this.starsT = new Float32Array(nStars);
    for (let i = 0; i < nStars; i++) {
      this.starsX[i] = Math.floor(2 + rand() * (W - 4));
      this.starsY[i] = Math.floor(2 + rand() * (H * 0.78 - 2));
      this.starsB[i] = 25 + rand() * 95;
      this.starsT[i] = rand() * Math.PI * 2;
    }
  }

  render(targetCtx: CanvasRenderingContext2D, t: number, dt: number) {
    const { W, H, U, N } = this;
    if (N === 0) {
      targetCtx.drawImage(this.bgCanvas, 0, 0);
      targetCtx.drawImage(this.skylineCanvas, 0, 0);
      return;
    }

    // 1. Compute 3D drone positions for current time t
    const cxVortex = 0.12 * Math.sin(0.5 * t);
    const cyVortex = 0.06 * Math.sin(0.37 * t) + 0.02;

    const R = 0.355 * (1 + 0.012 * Math.sin(2.2 * t));
    const aSph = 0.75 * t;
    const tl = 0.32;
    const ca = Math.cos(aSph),
      sa = Math.sin(aSph),
      ct = Math.cos(tl),
      st = Math.sin(tl);

    const isLaunch = t < TIMELINE.T_LAUNCH;
    const isVortex = t >= TIMELINE.T_LAUNCH && t < TIMELINE.T_SPHERE_START;
    const isToSphere = t >= TIMELINE.T_SPHERE_START && t < TIMELINE.T_SPHERE_FORMED;
    const isSphere = t >= TIMELINE.T_SPHERE_FORMED && t < TIMELINE.T_FACE_START;
    const isToFace = t >= TIMELINE.T_FACE_START && t < TIMELINE.T_FACE_FORMED;

    const uLaunch = t / TIMELINE.T_LAUNCH;
    const uSphere =
      (t - TIMELINE.T_SPHERE_START) / (TIMELINE.T_SPHERE_FORMED - TIMELINE.T_SPHERE_START);
    const uFace =
      (t - TIMELINE.T_FACE_START) / (TIMELINE.T_FACE_FORMED - TIMELINE.T_FACE_START);

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      let px = 0,
        py = 0,
        pz = 0;

      if (isLaunch || isVortex || isToSphere) {
        const r = this.vR[i];
        const om = 0.55 / (0.22 + r);
        const th = this.vTh[i] + om * t;
        const vx = r * Math.cos(th) + cxVortex;
        const vy = this.vY[i] + 0.04 * Math.sin(1.7 * t + this.phase[i]) + cyVortex;
        const vz = r * Math.sin(th);

        if (isLaunch) {
          const e = sstep((uLaunch - this.delayLaunch[i] * 0.7) / 0.3);
          const arcS = Math.sin(Math.PI * e);
          const gx = this.ground[i3],
            gy = this.ground[i3 + 1],
            gz = this.ground[i3 + 2];
          px = gx + (vx - gx) * e + this.arcLaunch[i3] * arcS;
          py = gy + (vy - gy) * e + this.arcLaunch[i3 + 1] * arcS;
          pz = gz + (vz - gz) * e + this.arcLaunch[i3 + 2] * arcS;
        } else if (isVortex) {
          px = vx;
          py = vy;
          pz = vz;
        } else {
          // isToSphere
          const spx = this.sph[i3],
            spy = this.sph[i3 + 1],
            spz = this.sph[i3 + 2];
          const rx = spx * ca + spz * sa;
          const rz = -spx * sa + spz * ca;
          const ry2 = spy * ct - rz * st;
          const rz2 = spy * st + rz * ct;
          const tx = rx * R;
          const ty = ry2 * R + 0.03;
          const tz = rz2 * R;

          const e = sstep((uSphere - this.delaySphere[i] * 0.6) / 0.4);
          const arcS = Math.sin(Math.PI * e);
          px = vx + (tx - vx) * e + this.arcSphere[i3] * arcS;
          py = vy + (ty - vy) * e + this.arcSphere[i3 + 1] * arcS;
          pz = vz + (tz - vz) * e + this.arcSphere[i3 + 2] * arcS;
        }
      } else if (isSphere || isToFace) {
        const spx = this.sph[i3],
          spy = this.sph[i3 + 1],
          spz = this.sph[i3 + 2];
        const rx = spx * ca + spz * sa;
        const rz = -spx * sa + spz * ca;
        const ry2 = spy * ct - rz * st;
        const rz2 = spy * st + rz * ct;
        const sx = rx * R;
        const sy = ry2 * R + 0.03;
        const sz = rz2 * R;

        if (isSphere) {
          px = sx;
          py = sy;
          pz = sz;
        } else {
          const e = sstep((uFace - this.delayFace[i] * 0.65) / 0.35);
          const arcS = Math.sin(Math.PI * e);
          const fx = this.face[i3],
            fy = this.face[i3 + 1],
            fz = this.face[i3 + 2];
          px = sx + (fx - sx) * e + this.arcFace[i3] * arcS;
          py = sy + (fy - sy) * e + this.arcFace[i3 + 1] * arcS;
          pz = sz + (fz - sz) * e + this.arcFace[i3 + 2] * arcS;
        }
      } else {
        // Portrait formed + hover shimmer
        px = this.face[i3] + 0.0015 * Math.sin(2 * t + this.phase[i]);
        py = this.face[i3 + 1] + 0.0015 * Math.cos(2.3 * t + this.phase[i] * 2);
        pz = this.face[i3 + 2];
      }

      this.pos[i3] = px;
      this.pos[i3 + 1] = py;
      this.pos[i3 + 2] = pz;
    }

    // 2. Camera sway & perspective projection + colors
    const sway = sstep((t - TIMELINE.T_FACE_START - 1.5) / 4.0);
    const yaw =
      0.17 * Math.sin(0.55 * (t - TIMELINE.T_FACE_START)) * sway +
      0.05 * Math.sin(0.4 * t);
    const pitch = 0.04 * Math.sin(0.43 * t) * sway;
    const cyCam = Math.cos(yaw),
      syCam = Math.sin(yaw);
    const cpCam = Math.cos(pitch),
      spCam = Math.sin(pitch);

    const ww = sstep((t - 7.5) / 2.5);
    const tw = sstep(
      (t - TIMELINE.T_FACE_START - 1.0) /
        (TIMELINE.T_FACE_FORMED - TIMELINE.T_FACE_START)
    );
    const launchFade = Math.min(1, Math.max(0, t / 0.6));
    const hasSweep = t > TIMELINE.T_FACE_FORMED;
    const sweepY = 0.75 - ((t - TIMELINE.T_FACE_FORMED) % 5.5) * 0.42;

    const r = this.rad;
    let visCount = 0;

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      const px = this.pos[i3];
      const py = this.pos[i3 + 1];
      const pz = this.pos[i3 + 2];

      const x = px * cyCam + pz * syCam;
      const z0 = -px * syCam + pz * cyCam;
      const y = py * cpCam - z0 * spCam;
      const z = py * spCam + z0 * cpCam;

      const k = TIMELINE.CAM_D / (TIMELINE.CAM_D + z);
      const sx = W * 0.5 + x * k * U;
      const sy = H * 0.47 - y * k * U;
      const ix = sx | 0;
      const iy = sy | 0;

      if (ix <= r || ix >= W - r - 1 || iy <= r || iy >= H - r - 1) continue;

      this.scrX[i] = ix;
      this.scrY[i] = iy;
      this.depthZ[i] = z;

      // Color blend: swarm -> warm -> face
      const sr = this.swarmCol[i3],
        sg = this.swarmCol[i3 + 1],
        sb = this.swarmCol[i3 + 2];
      const cr1 = sr + (1.0 - sr) * ww;
      const cg1 = sg + (0.8 - sg) * ww;
      const cb1 = sb + (0.7 - sb) * ww;

      const cr = cr1 + (this.faceCol[i3] - cr1) * tw;
      const cg = cg1 + (this.faceCol[i3 + 1] - cg1) * tw;
      const cb = cb1 + (this.faceCol[i3 + 2] - cb1) * tw;

      let bri = 1.0 + (this.faceBri[i] - 1.0) * tw;
      bri *= 0.86 + 0.14 * Math.sin(t * 6.0 + this.phase[i] * 3);
      const depthFade = 1 - 0.4 * Math.min(1, Math.max(0, (z + 0.4) / 0.8));
      bri *= depthFade * launchFade;

      if (hasSweep) {
        const dySweep = (py - sweepY) / 0.09;
        bri *= 1 + 0.32 * Math.exp(-(dySweep * dySweep));
      }

      const b255 = bri * 255;
      this.colU8[i3] = Math.min(255, Math.max(0, (cr * b255) | 0));
      this.colU8[i3 + 1] = Math.min(255, Math.max(0, (cg * b255) | 0));
      this.colU8[i3 + 2] = Math.min(255, Math.max(0, (cb * b255) | 0));

      this.sortIndices[visCount++] = i;
    }

    // Far-to-near depth sort (only visible indices)
    const visView = this.sortIndices.subarray(0, visCount);
    visView.sort((a, b) => this.depthZ[b] - this.depthZ[a]);

    // 3. Decay drone trail (0.70) and fireworks trail (0.90)
    const totalBytes = W * H * 4;
    const td = this.trailD;
    const tf = this.trailF;
    for (let p = 0; p < totalBytes; p += 4) {
      td[p] = (td[p] * 179) >> 8; // ~0.70
      td[p + 1] = (td[p + 1] * 179) >> 8;
      td[p + 2] = (td[p + 2] * 179) >> 8;

      tf[p] = (tf[p] * 230) >> 8; // ~0.90
      tf[p + 1] = (tf[p + 1] * 230) >> 8;
      tf[p + 2] = (tf[p + 2] * 230) >> 8;
    }

    // Stamp drones into td (taking max)
    for (let k = 0; k < visCount; k++) {
      const i = visView[k];
      const ix = this.scrX[i];
      const iy = this.scrY[i];
      const cr = this.colU8[i * 3];
      const cg = this.colU8[i * 3 + 1];
      const cb = this.colU8[i * 3 + 2];

      if (r > 0) {
        const dr = cr >> 1;
        const dg = cg >> 1;
        const db = cb >> 1;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (dx * dx + dy * dy <= r * r + 1) {
              const idx = ((iy + dy) * W + (ix + dx)) * 4;
              if (dr > td[idx]) td[idx] = dr;
              if (dg > td[idx + 1]) td[idx + 1] = dg;
              if (db > td[idx + 2]) td[idx + 2] = db;
            }
          }
        }
      }
      const cIdx = (iy * W + ix) * 4;
      td[cIdx] = cr;
      td[cIdx + 1] = cg;
      td[cIdx + 2] = cb;
    }

    // 4. Fireworks + twinkling stars into tf
    this.fw.update(t, dt);
    this.fw.drawToBuffer(tf, W, H, r);

    for (let s = 0; s < this.starsX.length; s++) {
      const twS = (0.55 + 0.45 * Math.sin(t * 2.0 + this.starsT[s])) * this.starsB[s];
      const sr = Math.min(255, twS | 0);
      const sb = Math.min(255, (twS * 1.1) | 0);
      const idx = (this.starsY[s] * W + this.starsX[s]) * 4;
      if (sr > tf[idx]) tf[idx] = sr;
      if (sr > tf[idx + 1]) tf[idx + 1] = sr;
      if (sb > tf[idx + 2]) tf[idx + 2] = sb;
    }

    // 5. Composite max(td, tf) into layerImgData
    const out = this.layerImgData.data;
    for (let p = 0; p < totalBytes; p += 4) {
      out[p] = td[p] > tf[p] ? td[p] : tf[p];
      out[p + 1] = td[p + 1] > tf[p + 1] ? td[p + 1] : tf[p + 1];
      out[p + 2] = td[p + 2] > tf[p + 2] ? td[p + 2] : tf[p + 2];
      out[p + 3] = 255;
    }
    this.layerCtx.putImageData(this.layerImgData, 0, 0);

    // 6. Compose final frame with multi-pass additive bloom + skyline
    targetCtx.globalCompositeOperation = "source-over";
    targetCtx.globalAlpha = 1;
    targetCtx.drawImage(this.bgCanvas, 0, 0);

    targetCtx.globalCompositeOperation = "lighter";
    targetCtx.drawImage(this.layerCanvas, 0, 0);

    // Bloom pass 1 (div 5, gain ~0.49)
    this.bloomCtx1.clearRect(0, 0, this.bloomCanvas1.width, this.bloomCanvas1.height);
    this.bloomCtx1.drawImage(
      this.layerCanvas,
      0,
      0,
      this.bloomCanvas1.width,
      this.bloomCanvas1.height
    );
    targetCtx.globalAlpha = 0.49;
    targetCtx.drawImage(this.bloomCanvas1, 0, 0, W, H);

    // Bloom pass 2 (div 14, gain ~0.59)
    this.bloomCtx2.clearRect(0, 0, this.bloomCanvas2.width, this.bloomCanvas2.height);
    this.bloomCtx2.drawImage(
      this.layerCanvas,
      0,
      0,
      this.bloomCanvas2.width,
      this.bloomCanvas2.height
    );
    targetCtx.globalAlpha = 0.59;
    targetCtx.drawImage(this.bloomCanvas2, 0, 0, W, H);

    targetCtx.globalAlpha = 1;
    targetCtx.globalCompositeOperation = "source-over";
    targetCtx.drawImage(this.skylineCanvas, 0, 0);
  }
}
