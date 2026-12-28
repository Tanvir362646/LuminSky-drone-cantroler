export type ColorMode = "warm" | "photo" | "white";
export type BgMode = "auto" | "keep";

export interface PortraitOptions {
  targetDrones: number;
  colorMode: ColorMode;
  bgMode: BgMode;
  darkCut: number; // 0..60
  invert: boolean;
  captionText: string;
}

export interface PortraitPointCloud {
  pts: Float32Array; // N * 3 (x, y, z)
  col: Float32Array; // N * 3 (r, g, b in 0..1)
  bri: Float32Array; // N
  count: number;
  spacing: number;
}

const WARM: [number, number, number] = [1.0, 0.8, 0.7];

const BAYER = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 16.0);

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values).sort();
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor((p / 100) * (sorted.length - 1)))
  );
  return sorted[idx];
}

function gaussianBlurGray(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);

  // Separable box-approx Gaussian (2 passes for smoothness & speed)
  const kernelSize = r * 2 + 1;
  const invK = 1 / kernelSize;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let sum = 0;
    for (let dx = -r; dx <= r; dx++) {
      const sx = Math.min(w - 1, Math.max(0, dx));
      sum += src[rowOff + sx];
    }
    for (let x = 0; x < w; x++) {
      tmp[rowOff + x] = sum * invK;
      const addX = Math.min(w - 1, x + r + 1);
      const subX = Math.max(0, x - r);
      sum += src[rowOff + addX] - src[rowOff + subX];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy++) {
      const sy = Math.min(h - 1, Math.max(0, dy));
      sum += tmp[sy * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * invK;
      const addY = Math.min(h - 1, y + r + 1);
      const subY = Math.max(0, y - r);
      sum += tmp[addY * w + x] - tmp[subY * w + x];
    }
  }

  return dst;
}

function detectBackgroundMask(
  sourceCanvas: HTMLCanvasElement
): { mask: Uint8Array; mw: number; mh: number } | null {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  const scale = Math.min(1, 220 / Math.max(sw, sh));
  const mw = Math.max(16, Math.round(sw * scale));
  const mh = Math.max(16, Math.round(sh * scale));

  const tmp = document.createElement("canvas");
  tmp.width = mw;
  tmp.height = mh;
  const tctx = tmp.getContext("2d")!;
  tctx.filter = "blur(1.2px)";
  tctx.drawImage(sourceCanvas, 0, 0, mw, mh);
  const data = tctx.getImageData(0, 0, mw, mh).data;

  const bg = new Uint8Array(mw * mh); // 1 = background
  const queue = new Int32Array(mw * mh);
  let head = 0;
  let tail = 0;

  const threshSq = 48 * 48 * 3;
  const seedPoints: Array<[number, number]> = [];
  for (let k = 0; k <= 8; k++) {
    const f = k / 8;
    const px = Math.round(f * (mw - 1));
    const py = Math.round(f * (mh - 1));
    seedPoints.push([px, 0], [px, mh - 1], [0, py], [mw - 1, py]);
  }

  const enqueue = (idx: number) => {
    if (bg[idx]) return;
    bg[idx] = 1;
    queue[tail++] = idx;
  };

  for (const [sx, sy] of seedPoints) {
    const sIdx = sy * mw + sx;
    if (bg[sIdx]) continue;
    const sr = data[sIdx * 4];
    const sg = data[sIdx * 4 + 1];
    const sb = data[sIdx * 4 + 2];
    enqueue(sIdx);

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % mw;
      const cy = (cur / mw) | 0;
      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx < mw - 1 ? cur + 1 : -1,
        cy > 0 ? cur - mw : -1,
        cy < mh - 1 ? cur + mw : -1,
      ];
      for (const nIdx of neighbors) {
        if (nIdx < 0 || bg[nIdx]) continue;
        const dr = data[nIdx * 4] - sr;
        const dg = data[nIdx * 4 + 1] - sg;
        const db = data[nIdx * 4 + 2] - sb;
        if (dr * dr + dg * dg + db * db <= threshSq) {
          enqueue(nIdx);
        }
      }
    }
  }

  // Foreground = 1 - bg
  const fg = new Uint8Array(mw * mh);
  let fgCount = 0;
  for (let i = 0; i < bg.length; i++) {
    fg[i] = bg[i] ? 0 : 1;
    fgCount += fg[i];
  }

  const frac = fgCount / (mw * mh);
  if (frac < 0.08 || frac > 0.97) {
    return null;
  }

  return { mask: fg, mw, mh };
}

function buildTextPoints(
  text: string,
  spacing: number,
  yCenter: number,
  maxW = 0.86,
  height = 0.085
): Float32Array {
  const trimmed = text.trim();
  if (!trimmed) return new Float32Array(0);

  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 240;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.font = "700 130px Outfit, Arial, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  ctx.fillText(trimmed, 20, 24);

  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const d = imgData.data;

  let minX = c.width,
    minY = c.height,
    maxX = 0,
    maxY = 0;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4] > 127) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return new Float32Array(0);

  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  const sc = Math.min(height / th, maxW / tw);
  const step = Math.max(1.2, spacing / sc);
  const dy = step * 0.8660254;
  const nj = Math.floor(th / dy) + 1;
  const ni = Math.floor(tw / step) + 2;

  const coords: number[] = [];
  for (let j = 0; j < nj; j++) {
    const py = j * dy;
    if (py >= th - 1) continue;
    const iy = minY + (py | 0);
    const xOff = (j % 2) * step * 0.5;
    for (let i = 0; i < ni; i++) {
      const px = i * step + xOff;
      if (px >= tw - 1) continue;
      const ix = minX + (px | 0);
      if (d[(iy * c.width + ix) * 4] > 127) {
        coords.push((px - tw / 2) * sc, -(py - th / 2) * sc + yCenter, -0.02);
      }
    }
  }
  return new Float32Array(coords);
}

export function buildPortraitCloud(
  source: HTMLImageElement | HTMLCanvasElement,
  options: PortraitOptions
): PortraitPointCloud {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  const maxDim = 540;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const fullW = Math.max(32, Math.round(srcW * scale));
  const fullH = Math.max(32, Math.round(srcH * scale));

  const workCanvas = document.createElement("canvas");
  workCanvas.width = fullW;
  workCanvas.height = fullH;
  const wctx = workCanvas.getContext("2d")!;
  wctx.drawImage(source, 0, 0, fullW, fullH);

  let cropX = 0;
  let cropY = 0;
  let cropW = fullW;
  let cropH = fullH;
  let fgMaskSmall: { mask: Uint8Array; mw: number; mh: number } | null = null;

  if (options.bgMode === "auto") {
    fgMaskSmall = detectBackgroundMask(workCanvas);
    if (fgMaskSmall) {
      const { mask, mw, mh } = fgMaskSmall;
      let minX = mw,
        minY = mh,
        maxX = 0,
        maxY = 0;
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++) {
          if (mask[y * mw + x]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX > minX && maxY > minY) {
        const pad = Math.round(0.03 * Math.max(fullW, fullH));
        const sx = fullW / mw;
        const sy = fullH / mh;
        cropX = Math.max(0, Math.floor(minX * sx) - pad);
        cropY = Math.max(0, Math.floor(minY * sy) - pad);
        const right = Math.min(fullW, Math.ceil((maxX + 1) * sx) + pad);
        const bottom = Math.min(fullH, Math.ceil((maxY + 1) * sy) + pad);
        cropW = Math.max(16, right - cropX);
        cropH = Math.max(16, bottom - cropY);
      }
    }
  }

  const pixels = wctx.getImageData(cropX, cropY, cropW, cropH).data;
  const w = cropW;
  const h = cropH;
  const total = w * h;

  const rgb = new Float32Array(total * 3);
  const lum = new Float32Array(total);
  const mask = new Uint8Array(total);
  const maskedLums: number[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p4 = idx * 4;
      const r = pixels[p4] / 255;
      const g = pixels[p4 + 1] / 255;
      const b = pixels[p4 + 2] / 255;
      rgb[idx * 3] = r;
      rgb[idx * 3 + 1] = g;
      rgb[idx * 3 + 2] = b;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[idx] = l;

      let inside = false;
      if (fgMaskSmall) {
        const fx = Math.min(
          fgMaskSmall.mw - 1,
          Math.max(0, Math.floor(((cropX + x) / fullW) * fgMaskSmall.mw))
        );
        const fy = Math.min(
          fgMaskSmall.mh - 1,
          Math.max(0, Math.floor(((cropY + y) / fullH) * fgMaskSmall.mh))
        );
        inside = fgMaskSmall.mask[fy * fgMaskSmall.mw + fx] === 1;
      } else {
        const nx = (x - w / 2) / (w / 2);
        const ny = (y - h / 2) / (h / 2);
        inside = nx * nx + ny * ny <= 1.0;
      }

      if (inside) {
        mask[idx] = 1;
        maskedLums.push(l);
      }
    }
  }

  const lumSample = new Float32Array(maskedLums);
  const lo = percentile(lumSample, 2);
  const hi = percentile(lumSample, 98);
  const denom = Math.max(hi - lo, 1e-3);

  const toneBase = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    let t = Math.min(1, Math.max(0, (lum[i] - lo) / denom));
    if (options.invert) t = 1 - t;
    toneBase[i] = t;
  }

  const blur = gaussianBlurGray(toneBase, w, h, Math.max(w, h) / 45);
  const tone = new Float32Array(total);
  const maskedTones: number[] = [];
  for (let i = 0; i < total; i++) {
    const val = Math.min(1, Math.max(0, toneBase[i] + 1.1 * (toneBase[i] - blur[i])));
    tone[i] = val;
    if (mask[i]) maskedTones.push(val);
  }

  const thr = percentile(new Float32Array(maskedTones), options.darkCut);

  const countForSpacing = (s: number): number => {
    const dy = s * 0.8660254;
    const nj = Math.floor(h / dy) + 1;
    const ni = Math.floor(w / s) + 2;
    let cnt = 0;
    for (let j = 0; j < nj; j++) {
      const py = j * dy;
      if (py >= h - 1) continue;
      const yi = py | 0;
      const jMod = j & 3;
      const xOff = (j & 1) * s * 0.5;
      for (let i = 0; i < ni; i++) {
        const px = i * s + xOff;
        if (px >= w - 1) continue;
        const xi = px | 0;
        const idx = yi * w + xi;
        if (!mask[idx]) continue;
        const bayerVal = BAYER[jMod * 4 + (i & 3)];
        if (tone[idx] + (bayerVal - 0.5) * 0.35 > thr) {
          cnt++;
        }
      }
    }
    return cnt;
  };

  let loS = 1.0;
  let hiS = Math.max(w, h);
  for (let iter = 0; iter < 26; iter++) {
    const mid = (loS + hiS) * 0.5;
    if (countForSpacing(mid) > options.targetDrones) {
      loS = mid;
    } else {
      hiS = mid;
    }
  }
  const sImg = hiS;

  const dy = sImg * 0.8660254;
  const nj = Math.floor(h / dy) + 1;
  const ni = Math.floor(w / sImg) + 2;

  const selX: number[] = [];
  const selY: number[] = [];
  const selTv: number[] = [];
  const selCol: number[] = [];

  for (let j = 0; j < nj; j++) {
    const py = j * dy;
    if (py >= h - 1) continue;
    const yi = py | 0;
    const jMod = j & 3;
    const xOff = (j & 1) * sImg * 0.5;
    for (let i = 0; i < ni; i++) {
      const px = i * sImg + xOff;
      if (px >= w - 1) continue;
      const xi = px | 0;
      const idx = yi * w + xi;
      if (!mask[idx]) continue;
      const tv = tone[idx];
      const bayerVal = BAYER[jMod * 4 + (i & 3)];
      if (tv + (bayerVal - 0.5) * 0.35 > thr) {
        selX.push(px);
        selY.push(py);
        selTv.push(tv);
        selCol.push(rgb[idx * 3], rgb[idx * 3 + 1], rgb[idx * 3 + 2]);
      }
    }
  }

  const kCount = selX.length;
  const PH = 1.18;
  const sc = Math.min(PH / h, 0.9 / w);

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  const xArr = new Float32Array(kCount);
  const yArr = new Float32Array(kCount);
  for (let i = 0; i < kCount; i++) {
    const x = (selX[i] - w / 2) * sc;
    const y = -(selY[i] - h / 2) * sc;
    xArr[i] = x;
    yArr[i] = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const midX = (maxX + minX) * 0.5;
  const midY = (maxY + minY) * 0.5;
  let absMaxX = 1e-3;
  let absMaxY = 1e-3;
  let portraitMinY = Infinity;
  for (let i = 0; i < kCount; i++) {
    xArr[i] -= midX;
    yArr[i] = yArr[i] - midY + 0.03;
    if (Math.abs(xArr[i]) > absMaxX) absMaxX = Math.abs(xArr[i]);
    if (Math.abs(yArr[i]) > absMaxY) absMaxY = Math.abs(yArr[i]);
    if (yArr[i] < portraitMinY) portraitMinY = yArr[i];
  }

  const textPts =
    options.captionText.trim().length > 0
      ? buildTextPoints(options.captionText, sImg * sc, (isFinite(portraitMinY) ? portraitMinY : -0.4) - 0.075)
      : new Float32Array(0);
  const textCount = (textPts.length / 3) | 0;
  const totalN = kCount + textCount;

  const pts = new Float32Array(totalN * 3);
  const col = new Float32Array(totalN * 3);
  const bri = new Float32Array(totalN);

  for (let i = 0; i < kCount; i++) {
    const x = xArr[i];
    const y = yArr[i];
    const tv = selTv[i];
    const rx = x / absMaxX;
    const ry = y / absMaxY;
    const z = -(
      0.11 * Math.sqrt(Math.max(0, Math.min(1, 1 - 0.55 * rx * rx - 0.35 * ry * ry))) +
      0.035 * tv
    );
    pts[i * 3] = x;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = z;

    if (options.colorMode === "photo") {
      const r = selCol[i * 3];
      const g = selCol[i * 3 + 1];
      const b = selCol[i * 3 + 2];
      const m = Math.max(r, g, b, 0.35);
      col[i * 3] = 0.65 * (r / m) + 0.35 * WARM[0];
      col[i * 3 + 1] = 0.65 * (g / m) + 0.35 * WARM[1];
      col[i * 3 + 2] = 0.65 * (b / m) + 0.35 * WARM[2];
    } else if (options.colorMode === "white") {
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.97;
      col[i * 3 + 2] = 0.92;
    } else {
      col[i * 3] = WARM[0];
      col[i * 3 + 1] = WARM[1];
      col[i * 3 + 2] = WARM[2];
    }

    bri[i] = 0.45 + 0.55 * Math.min(1, Math.max(0, tv));
  }

  for (let i = 0; i < textCount; i++) {
    const idx = kCount + i;
    pts[idx * 3] = textPts[i * 3];
    pts[idx * 3 + 1] = textPts[i * 3 + 1];
    pts[idx * 3 + 2] = textPts[i * 3 + 2];
    col[idx * 3] = 0.85;
    col[idx * 3 + 1] = 0.75;
    col[idx * 3 + 2] = 1.0;
    bri[idx] = 0.95;
  }

  return {
    pts,
    col,
    bri,
    count: totalN,
    spacing: sImg * sc,
  };
}
