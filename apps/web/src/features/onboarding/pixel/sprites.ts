// The DJL crew: the letters D, J and L as pixel characters with eyes, hands and feet, each with a small open car, and three
// pieces of food for the roadside. Drawn for DJL Order on a grid, one character per cell: Y yellow, K black, W white, G grey,
// "." nothing. `outlined` adds the black edge (O), so a sprite reads on yellow, on white and on black alike.
export type Grid = readonly string[];
type Canvas = string[][];

const blank = (w: number, h: number): Canvas => Array.from({ length: h }, () => Array<string>(w).fill("."));

function stamp(canvas: Canvas, rows: Grid, x: number, y: number): void {
  rows.forEach((row, r) => {
    [...row].forEach((cell, c) => {
      const line = canvas[y + r];
      if (cell !== "." && line && x + c >= 0 && x + c < line.length) line[x + c] = cell;
    });
  });
}

const SOLID = new Set(["Y", "K", "W"]);
const FILLED = new Set(["Y", "K", "W", "G"]);

/** The grid with a one-cell black edge round everything solid. Smoke (G) gets none. */
export function outlined(canvas: readonly (readonly string[])[], edge: ReadonlySet<string> = SOLID): Grid {
  const solid = (r: number, c: number) => edge.has(canvas[r]?.[c] ?? ".");
  return canvas.map((row, r) => row.map((cell, c) => (cell === "." && (solid(r - 1, c) || solid(r + 1, c) || solid(r, c - 1) || solid(r, c + 1)) ? "O" : cell)).join(""));
}

interface Letter {
  readonly rows: Grid;
  /** Column of each leg, and of each arm where it leaves the body. */
  readonly legs: readonly [number, number];
  readonly arms: readonly [number, number];
  readonly armRow: number;
  /** Left column of each eye; both sit on rows 2 and 3. */
  readonly eyes: readonly [number, number];
}

const D: Letter = {
  rows: ["YYYYYYYY....", "YYYYYYYYYY..", "YYWWYYWWYYY.", "YYWKYYWKYYYY", "YYYYYYYYYYYY", "YYYY....YYYY", "YYYY....YYYY", "YYYY....YYYY", "YYYY....YYYY", "YYYYYYYYYYY.", "YYYYYYYYYY..", "YYYYYYYY...."],
  legs: [2, 7], arms: [-2, 12], armRow: 6, eyes: [2, 6],
};
const J: Letter = {
  rows: ["..YYYYYYYYYY", "..YYYYYYYYYY", "..YYYWWYWWYY", "..YYYWKYWKYY", "......YYYYY.", "......YYYYY.", "......YYYYY.", "YY....YYYYY.", "YYY...YYYYY.", "YYYY.YYYYYY.", ".YYYYYYYYY..", "..YYYYYYY..."],
  legs: [3, 7], arms: [4, 11], armRow: 5, eyes: [5, 8],
};
const L: Letter = {
  rows: ["YYYYYYY.....", "YYYYYYY.....", "YWWYWWY.....", "YWKYWKY.....", "YYYYYYY.....", "YYYYYYY.....", "YYYYYYY.....", "YYYYYYY.....", "YYYYYYYYYYYY", "YYYYYYYYYYYY", "YYYYYYYYYYYY", "YYYYYYYYYYYY"],
  legs: [1, 8], arms: [-2, 7], armRow: 5, eyes: [1, 4],
};
const LETTERS = [D, J, L] as const;

export const STAND = { w: 18, h: 16, x: 3, y: 1 } as const;

/** A letter on its feet. Step 0: hands down, both feet on the ground. Step 1: hands up, one foot lifted. */
function standing(letter: Letter, step: 0 | 1): Grid {
  const canvas = blank(STAND.w, STAND.h);
  const { x, y } = STAND;
  stamp(canvas, letter.rows, x, y);
  const [legA, legB] = letter.legs;
  stamp(canvas, ["YY", "YYY"], x + legA, y + 12);
  stamp(canvas, step === 0 ? ["YY", "YYY"] : ["YYY"], x + legB, y + 12);
  const [armA, armB] = letter.arms;
  const hand = letter.armRow + (step === 0 ? 1 : -1);
  stamp(canvas, ["YY"], x + armA, y + letter.armRow);
  stamp(canvas, ["Y"], x + armA, y + hand);
  stamp(canvas, ["YY"], x + armB, y + letter.armRow);
  stamp(canvas, ["Y"], x + armB + 1, y + hand);
  return outlined(canvas);
}

// A low open car, nose to the right: spoiler, windscreen, a black stripe, a headlight.
const CAR_BODY: Grid = ["YY....................W...", "YY...................WW...", "YYYYYYYYYYYYYYYYYYYYYYYY..", "YYYYYYYYYYYYYYYYYYYYYYYYYW", "YKKKKKKKKKKKKKKKKKKKKKKKYY", "YYYKKKKKYYYYYYYYYKKKKKYYYY"];
const WHEELS: readonly Grid[] = [["..KKKWKKK.......KKKWKKK...", "...KKKKK.........KKKKK...."], ["..KKKKKKK.......KKKKKKK...", "...KKWKK.........KKWKK...."]];
const SMOKE: readonly Grid[] = [["GG"], [".G", "G."]];

export const RIDE = { w: 31, h: 21, car: 4, seat: 9, y: 1 } as const;

/** A letter in its car. The two steps turn the wheels and puff the exhaust. */
function riding(letter: Letter, step: 0 | 1): Grid {
  const canvas = blank(RIDE.w, RIDE.h);
  stamp(canvas, letter.rows, RIDE.seat, RIDE.y);
  stamp(canvas, CAR_BODY, RIDE.car, RIDE.y + 10);
  stamp(canvas, WHEELS[step] ?? [], RIDE.car, RIDE.y + 16);
  stamp(canvas, SMOKE[step] ?? [], 0, RIDE.y + 14 - step);
  return outlined(canvas);
}

export interface Sprite { readonly steps: readonly [Grid, Grid]; readonly eyes: readonly [number, number]; readonly eyeRow: number }

export const CREW: readonly Sprite[] = LETTERS.map((l) => ({ steps: [standing(l, 0), standing(l, 1)], eyes: [STAND.x + l.eyes[0], STAND.x + l.eyes[1]], eyeRow: STAND.y + 2 }));
export const CARS: readonly Sprite[] = LETTERS.map((l) => ({ steps: [riding(l, 0), riding(l, 1)], eyes: [RIDE.seat + l.eyes[0], RIDE.seat + l.eyes[1]], eyeRow: RIDE.y + 2 }));

const food = (rows: Grid): Grid => {
  const canvas = blank((rows[0]?.length ?? 0) + 2, rows.length + 2);
  stamp(canvas, rows, 1, 1);
  return outlined(canvas, FILLED);
};

export const FOOD = {
  burger: food(["..YYYYYY..", ".YYWYYWYY.", "YYYYYYYYYY", "GGGGGGGGGG", "WWWWWWWWWW", "YYYYYYYYYY", ".YYYYYYYY."]),
  boba: food(["....WW..", "...WW...", "WWWWWWWW", ".YYYYYY.", ".YYYYYY.", ".YKYYKY.", ".YYKYYY.", "..YKYK..", "..YYYY.."]),
  fries: food(["Y.Y.Y.Y", "Y.YYY.Y", "YYYYYYY", "WWWWWWW", "WKKWKKW", "WWWWWWW", ".WWWWW.", ".WWWWW."]),
} as const;
export type FoodKind = keyof typeof FOOD;
