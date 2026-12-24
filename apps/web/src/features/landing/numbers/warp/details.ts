// The small drawing under each number: a slider, a dial, a waveform or a crosshair.
import { ink, WHITE, type Rgb } from "./colour.ts";

type Ctx = CanvasRenderingContext2D;
export interface DetailInput { readonly accent: Rgb; readonly family: string; readonly scale: number; readonly mark: string; readonly size: number }
const font = (weight: number, px: number, family: string) => `${weight} ${px}px ${family}`;

export function slider(ctx: Ctx, { accent, family, scale, mark }: DetailInput): void {
  const from = 24, to = 232, y = 197.5, knob = from + 4, line = ctx.createLinearGradient(from, 0, to, 0);
  line.addColorStop(0, ink(accent, 0.85)); line.addColorStop(1, ink(accent, 0.35));
  ctx.fillStyle = line; ctx.fillRect(from, y - 0.6, to - from, 1.2);
  ctx.save();
  ctx.shadowColor = ink(accent, 0.95); ctx.shadowBlur = 9 * scale; ctx.fillStyle = ink(WHITE, 1);
  ctx.beginPath(); ctx.arc(knob, y, 4.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.font = font(400, 7.3, family); ctx.fillStyle = ink(WHITE, 0.6); ctx.fillText(mark, 14, 208);
}

export function dial(ctx: Ctx, { accent }: DetailInput): void {
  for (let i = 0; i < 132; i++) {
    const a = (i / 132) * Math.PI * 2 - Math.PI / 2, top = 0.5 + 0.5 * Math.cos(a + Math.PI / 2);
    const end = 72 + 4.5 * Math.abs(0.5 + 0.5 * Math.sin(i * 12.9898) * Math.sin(i * 4.1414 + 1.3)) + 2 * top;
    ctx.strokeStyle = ink(accent, 0.22 + 0.5 * top * top); ctx.lineWidth = 1 + 0.7 * top;
    ctx.beginPath(); ctx.moveTo(126 + Math.cos(a) * 68, 156 + Math.sin(a) * 68); ctx.lineTo(126 + Math.cos(a) * end, 156 + Math.sin(a) * end); ctx.stroke();
  }
}

export function wave(ctx: Ctx, { accent }: DetailInput): void {
  ctx.fillStyle = "rgba(0, 0, 0, 0.32)"; ctx.beginPath(); ctx.arc(27, 157, 18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ink(WHITE, 0.75); ctx.lineWidth = 0.9;
  for (const x of [27, 199]) { ctx.beginPath(); ctx.moveTo(x - 3, 157); ctx.lineTo(x + 3, 157); ctx.moveTo(x, 154); ctx.lineTo(x, 160); ctx.stroke(); }
  for (let i = 0; i < 56; i++) {
    const marked = i === 23, half = marked ? 8 : 1.5 + 6.5 * Math.abs(Math.sin(i * 1.7 + 0.4) * Math.cos(i * 0.53));
    ctx.fillStyle = marked ? ink(accent, 0.95) : ink(WHITE, 0.3); ctx.fillRect(43 + i * 3, 204 - half, marked ? 1.4 : 0.9, half * 2);
  }
}

export function cross(ctx: Ctx, { family, mark, size }: DetailInput): void {
  ctx.fillStyle = ink(WHITE, 0.28); ctx.fillRect(105.5, 66, 0.8, 182); ctx.fillRect(12, 156.5, 186, 0.8);
  ctx.textAlign = "center";
  ctx.font = font(300, size * 0.72, family); ctx.fillStyle = ink(WHITE, 0.07); ctx.fillText("28", 106, 122);
  for (const [x, y, letter] of [[28, 137, "A"], [181, 170, "文"]] as const) {
    ctx.fillStyle = "rgba(20, 6, 4, 0.35)"; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink(WHITE, 0.7); ctx.font = font(500, 5, family); ctx.fillText(letter, x, y + 1.7);
  }
  ctx.textAlign = "left"; ctx.font = font(400, 6, family);
  const wide = ctx.measureText(mark).width;
  ctx.fillStyle = ink(WHITE, 0.1); ctx.beginPath(); ctx.roundRect(198 - wide, 24, wide + 10, 12, 3); ctx.fill();
  ctx.fillStyle = ink(WHITE, 0.6); ctx.fillText(mark, 203 - wide, 32.2);
}
