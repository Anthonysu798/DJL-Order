// Colours and the blended ground of a card.
export type Rgb = readonly [number, number, number];
export function rgb(hex: string): Rgb { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export const ink = ([r, g, b]: Rgb, alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
export const WHITE: Rgb = [255, 255, 255];

const COLUMNS = 6, ROWS = 7;
/** How much each of four neighbours counts, for a smooth blend with no visible grid. */
function weights(t: number): readonly number[] { const i = 1 - t; return [i ** 3 / 6, (3 * t ** 3 - 6 * t ** 2 + 4) / 6, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6, t ** 3 / 6]; }
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

export function paintMesh(ctx: CanvasRenderingContext2D, w: number, h: number, mesh: string): void {
  const grid = mesh.split(" ").map(rgb), img = ctx.createImageData(w, h);
  const across = Array.from({ length: w }, (_, x) => { const u = ((x + 0.5) / w) * (COLUMNS - 1), i = Math.floor(u); return weights(u - i).map((k, n) => [k, clamp(i - 1 + n, COLUMNS - 1)] as const); });
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * (ROWS - 1), j = Math.floor(v), down = weights(v - j);
    const row = Array.from({ length: COLUMNS }, (_, i) => down.reduce<Rgb>((sum, k, n) => { const c = grid[clamp(j - 1 + n, ROWS - 1) * COLUMNS + i] ?? WHITE; return [sum[0] + c[0] * k, sum[1] + c[1] * k, sum[2] + c[2] * k]; }, [0, 0, 0]));
    across.forEach((near, x) => {
      let r = 0, g = 0, b = 0;
      for (const [k, i] of near) { const c = row[i] ?? WHITE; r += c[0] * k; g += c[1] * k; b += c[2] * k; }
      img.data.set([r, g, b, 255], (y * w + x) * 4);
    });
  }
  ctx.putImageData(img, 0, 0);
}
