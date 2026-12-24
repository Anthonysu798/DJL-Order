// Draws one card: ground, title, drawing, number, footer.
import type { Detail, NumberCard } from "../numberCards.ts";
import { ink, paintMesh, rgb, WHITE } from "./colour.ts";
import { cross, dial, slider, wave } from "./details.ts";
import { CARD_HEIGHT, CARD_WIDTH } from "./pose.ts";

export interface CardFace extends NumberCard { readonly title: string; readonly foot: string; readonly mark: string }
const DRAW = { slider, ring: dial, wave, cross } as const;
const CENTRE: Readonly<Record<Detail, number>> = { slider: 127, ring: 127, wave: 112, cross: 106 };
const font = (weight: number, px: number, family: string) => `${weight} ${px}px ${family}`;
/** The font size at which a letter stands `cap` tall, whatever the font. */
function sizeFor(ctx: CanvasRenderingContext2D, family: string, cap: number, letter: string): number {
  ctx.font = font(300, 100, family);
  return (cap / (ctx.measureText(letter).actualBoundingBoxAscent || 71)) * 100;
}

function paintNumber(ctx: CanvasRenderingContext2D, card: CardFace, family: string, size: number, scale: number): void {
  const [first, last] = card.numeral.map(rgb), unitSize = size * 0.31;
  ctx.font = font(300, size, family);
  const wide = ctx.measureText(card.value).width;
  ctx.font = font(300, unitSize, family);
  const unit = card.unit ? ctx.measureText(card.unit).width + 4 : 0, x = CENTRE[card.detail] - (wide + unit) / 2 + (card.detail === "cross" ? unit / 2 : 0);
  const fill = ctx.createLinearGradient(x, 0, x + wide, 0);
  fill.addColorStop(0, ink(first ?? WHITE, 1)); fill.addColorStop(1, ink(last ?? WHITE, 1));
  ctx.save();
  ctx.shadowColor = ink(last ?? WHITE, 0.35); ctx.shadowBlur = 10 * scale;
  ctx.font = font(300, size, family); ctx.fillStyle = fill; ctx.fillText(card.value, x, 186);
  if (card.unit) { ctx.font = font(300, unitSize, family); ctx.fillStyle = ink(last ?? WHITE, 1); ctx.fillText(card.unit, x + wide + 4, 136 + unitSize * 0.72); }
  ctx.restore();
}

export function paintCard(card: CardFace, width: number, family: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), scale = width / CARD_WIDTH;
  canvas.width = width; canvas.height = Math.round((width * CARD_HEIGHT) / CARD_WIDTH);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  paintMesh(ctx, canvas.width, canvas.height, card.mesh);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = font(300, sizeFor(ctx, family, 7.9, "H"), family);
  ctx.fillStyle = ink(WHITE, 0.92);
  card.title.split("\n").slice(0, 2).forEach((line, i) => { ctx.fillText(line, 17, 37 + i * 14); });
  ctx.fillText(card.foot, 17, 295);
  const size = sizeFor(ctx, family, 50, "0");
  DRAW[card.detail](ctx, { accent: rgb(card.accent), family, scale, mark: card.mark, size });
  paintNumber(ctx, card, family, size, scale);
  return canvas;
}
