export type SamplePresetId = "aurelia" | "astronaut" | "owl";

export interface SamplePreset {
  id: SamplePresetId;
  label: string;
  subtitle: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  { id: "aurelia", label: "Classical Portrait", subtitle: "Chiaroscuro sculpture study" },
  { id: "astronaut", label: "Orbital Explorer", subtitle: "Helmet & visor reflections" },
  { id: "owl", label: "Celestial Owl", subtitle: "Symmetrical feather detail" },
];

export function createSamplePortraitCanvas(preset: SamplePresetId): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 760;
  const ctx = canvas.getContext("2d")!;

  // Dark studio background so auto background removal or oval mask isolates the subject cleanly
  ctx.fillStyle = "#080910";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (preset === "aurelia") {
    drawClassicalPortrait(ctx, canvas.width, canvas.height);
  } else if (preset === "astronaut") {
    drawAstronautPortrait(ctx, canvas.width, canvas.height);
  } else {
    drawOwlPortrait(ctx, canvas.width, canvas.height);
  }

  return canvas;
}

function drawClassicalPortrait(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.5;
  const cy = h * 0.43;

  // Soft studio rim halo
  const halo = ctx.createRadialGradient(cx - 40, cy - 30, 40, cx, cy, 320);
  halo.addColorStop(0, "rgba(255, 228, 196, 0.16)");
  halo.addColorStop(1, "rgba(8, 9, 16, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Shoulders & neck
  const bustGrad = ctx.createLinearGradient(cx - 180, cy + 120, cx + 180, h);
  bustGrad.addColorStop(0, "#e5c5a6");
  bustGrad.addColorStop(0.5, "#b38466");
  bustGrad.addColorStop(1, "#30211c");
  ctx.fillStyle = bustGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 56, cy + 125);
  ctx.quadraticCurveTo(cx - 80, cy + 205, cx - 210, h - 40);
  ctx.lineTo(cx + 210, h - 40);
  ctx.quadraticCurveTo(cx + 80, cy + 205, cx + 56, cy + 125);
  ctx.closePath();
  ctx.fill();

  // Collarbone highlight
  ctx.strokeStyle = "rgba(255, 238, 220, 0.55)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 115, cy + 225);
  ctx.quadraticCurveTo(cx - 40, cy + 245, cx - 10, cy + 230);
  ctx.moveTo(cx + 115, cy + 225);
  ctx.quadraticCurveTo(cx + 40, cy + 245, cx + 10, cy + 230);
  ctx.stroke();

  // Back hair silhouette
  ctx.fillStyle = "#3b2720";
  ctx.beginPath();
  ctx.ellipse(cx, cy - 15, 162, 195, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face oval with dramatic key light from top-left
  const faceGrad = ctx.createRadialGradient(cx - 48, cy - 45, 22, cx + 15, cy + 15, 175);
  faceGrad.addColorStop(0, "#fff2e4");
  faceGrad.addColorStop(0.45, "#e8be9c");
  faceGrad.addColorStop(0.82, "#9f6c52");
  faceGrad.addColorStop(1, "#3b231b");
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 118, cy - 35);
  ctx.bezierCurveTo(cx - 122, cy - 155, cx + 122, cy - 155, cx + 118, cy - 35);
  ctx.bezierCurveTo(cx + 115, cy + 75, cx + 58, cy + 152, cx, cy + 158);
  ctx.bezierCurveTo(cx - 58, cy + 152, cx - 115, cy + 75, cx - 118, cy - 35);
  ctx.fill();

  // Cheekbone & forehead highlights
  ctx.fillStyle = "rgba(255, 248, 240, 0.36)";
  ctx.beginPath();
  ctx.ellipse(cx - 42, cy - 72, 46, 26, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - 55, cy + 18, 32, 20, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Eye sockets & eyebrows
  for (const side of [-1, 1]) {
    const ex = cx + side * 46;
    const ey = cy - 14;

    // Socket shadow
    const sock = ctx.createRadialGradient(ex, ey, 4, ex, ey, 34);
    sock.addColorStop(0, "rgba(40, 20, 16, 0.65)");
    sock.addColorStop(1, "rgba(40, 20, 16, 0)");
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 34, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyebrow
    ctx.strokeStyle = "#2b1914";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ex - side * 26, ey - 20);
    ctx.quadraticCurveTo(ex + side * 2, ey - 31, ex + side * 28, ey - 18);
    ctx.stroke();

    // Sclera & iris
    ctx.fillStyle = "#f7efe8";
    ctx.beginPath();
    ctx.ellipse(ex, ey, 20, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2c1d18";
    ctx.beginPath();
    ctx.arc(ex, ey, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Catchlight
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex - 3, ey - 3, 3, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid crease
    ctx.strokeStyle = "#22120e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ex - 22, ey);
    ctx.quadraticCurveTo(ex, ey - 14, ex + 22, ey);
    ctx.stroke();
  }

  // Nose bridge & tip highlight
  const noseGrad = ctx.createLinearGradient(cx - 12, cy - 16, cx + 18, cy + 56);
  noseGrad.addColorStop(0, "rgba(255, 245, 235, 0.72)");
  noseGrad.addColorStop(1, "rgba(255, 224, 198, 0.15)");
  ctx.strokeStyle = noseGrad;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 2, cy - 22);
  ctx.lineTo(cx - 4, cy + 46);
  ctx.stroke();

  // Nose underside shadow
  ctx.fillStyle = "rgba(48, 22, 18, 0.68)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 58, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lips
  ctx.fillStyle = "#8a423c";
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy + 92);
  ctx.quadraticCurveTo(cx - 14, cy + 80, cx, cy + 85);
  ctx.quadraticCurveTo(cx + 14, cy + 80, cx + 34, cy + 92);
  ctx.quadraticCurveTo(cx, cy + 97, cx - 34, cy + 92);
  ctx.fill();

  ctx.fillStyle = "#c97a6e";
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy + 94);
  ctx.quadraticCurveTo(cx, cy + 114, cx + 30, cy + 94);
  ctx.quadraticCurveTo(cx, cy + 98, cx - 30, cy + 94);
  ctx.fill();

  // Lip highlight
  ctx.fillStyle = "rgba(255, 235, 225, 0.65)";
  ctx.beginPath();
  ctx.ellipse(cx - 4, cy + 101, 13, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair strands framing face
  ctx.strokeStyle = "#f2cfb3";
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const angle = -Math.PI * 0.85 + t * Math.PI * 0.7;
    const x0 = cx + Math.cos(angle) * 124;
    const y0 = cy - 30 + Math.sin(angle) * 145;
    ctx.globalAlpha = 0.25 + 0.35 * Math.sin(t * Math.PI);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 + (x0 < cx ? -28 : 28), y0 + 110, x0 + (x0 < cx ? -18 : 18), y0 + 220);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawAstronautPortrait(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.5;
  const cy = h * 0.44;

  // Suit shoulders
  const suitGrad = ctx.createLinearGradient(cx - 210, cy + 120, cx + 210, h - 40);
  suitGrad.addColorStop(0, "#f1f5f9");
  suitGrad.addColorStop(0.55, "#94a3b8");
  suitGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = suitGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 220, h - 45);
  ctx.quadraticCurveTo(cx - 190, cy + 145, cx - 95, cy + 135);
  ctx.lineTo(cx + 95, cy + 135);
  ctx.quadraticCurveTo(cx + 190, cy + 145, cx + 220, h - 45);
  ctx.closePath();
  ctx.fill();

  // Neck ring
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 140, 118, 28, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Outer Helmet shell
  const helmetGrad = ctx.createRadialGradient(cx - 60, cy - 70, 30, cx + 20, cy + 20, 210);
  helmetGrad.addColorStop(0, "#ffffff");
  helmetGrad.addColorStop(0.5, "#cbd5e1");
  helmetGrad.addColorStop(0.85, "#475569");
  helmetGrad.addColorStop(1, "#0f172a");
  ctx.fillStyle = helmetGrad;
  ctx.beginPath();
  ctx.arc(cx, cy - 10, 168, 0, Math.PI * 2);
  ctx.fill();

  // Visor recessed dark gold/amber reflection
  const visorGrad = ctx.createRadialGradient(cx - 45, cy - 45, 16, cx + 10, cy, 140);
  visorGrad.addColorStop(0, "#fde68a");
  visorGrad.addColorStop(0.32, "#d97706");
  visorGrad.addColorStop(0.7, "#1e1b4b");
  visorGrad.addColorStop(1, "#03040c");
  ctx.fillStyle = visorGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 4, 126, 112, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp horizon & star reflection inside visor
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx - 10, cy + 130, 165, Math.PI * 1.24, Math.PI * 1.72);
  ctx.stroke();

  // Specular glint on visor
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.beginPath();
  ctx.ellipse(cx - 64, cy - 52, 26, 12, -0.65, 0, Math.PI * 2);
  ctx.fill();

  // Chest control module details
  ctx.fillStyle = "#334155";
  ctx.fillRect(cx - 70, cy + 195, 140, 88);
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - 70, cy + 195, 140, 88);
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(cx - 48, cy + 218, 36, 16);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(cx + 12, cy + 218, 36, 16);
}

function drawOwlPortrait(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.5;
  const cy = h * 0.45;

  // Body & chest feathers
  const bodyGrad = ctx.createRadialGradient(cx, cy + 70, 20, cx, cy + 90, 220);
  bodyGrad.addColorStop(0, "#f5e6d3");
  bodyGrad.addColorStop(0.6, "#8c6b54");
  bodyGrad.addColorStop(1, "#1e1612");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 115, 145, 195, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head & ear tufts
  ctx.fillStyle = "#6e513d";
  ctx.beginPath();
  ctx.moveTo(cx - 135, cy - 155);
  ctx.lineTo(cx - 58, cy - 95);
  ctx.quadraticCurveTo(cx, cy - 118, cx + 58, cy - 95);
  ctx.lineTo(cx + 135, cy - 155);
  ctx.quadraticCurveTo(cx + 140, cy - 20, cx + 118, cy + 45);
  ctx.quadraticCurveTo(cx, cy + 92, cx - 118, cy + 45);
  ctx.quadraticCurveTo(cx - 140, cy - 20, cx - 135, cy - 155);
  ctx.fill();

  // Facial discs
  for (const side of [-1, 1]) {
    const dx = cx + side * 56;
    const dy = cy - 22;
    const disc = ctx.createRadialGradient(dx, dy, 10, dx, dy, 66);
    disc.addColorStop(0, "#fff5e6");
    disc.addColorStop(0.75, "#cfa987");
    disc.addColorStop(1, "#3b281c");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(dx, dy, 64, 0, Math.PI * 2);
    ctx.fill();

    // Glowing amber eye
    ctx.fillStyle = "#18100c";
    ctx.beginPath();
    ctx.arc(dx, dy, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(dx, dy, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#09090b";
    ctx.beginPath();
    ctx.arc(dx, dy, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(dx - 7, dy - 7, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Beak
  ctx.fillStyle = "#fcd34d";
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy - 4);
  ctx.lineTo(cx + 16, cy - 4);
  ctx.lineTo(cx, cy + 36);
  ctx.closePath();
  ctx.fill();

  // Chest feather V-patterns
  ctx.strokeStyle = "rgba(255, 240, 220, 0.72)";
  ctx.lineWidth = 3;
  for (let row = 0; row < 5; row++) {
    const ry = cy + 95 + row * 34;
    const count = 4 - Math.floor(row / 2);
    for (let k = -count; k <= count; k++) {
      const rx = cx + k * 24;
      ctx.beginPath();
      ctx.moveTo(rx - 9, ry - 6);
      ctx.lineTo(rx, ry + 8);
      ctx.lineTo(rx + 9, ry - 6);
      ctx.stroke();
    }
  }
}
