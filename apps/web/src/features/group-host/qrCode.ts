// A QR code for the link (ISO/IEC 18004), drawn here so the link, which carries a key, goes to nobody else and no package is
// needed for one picture. Bytes only, error correction M, up to 213 bytes: more than twice what a link needs.
interface Version { readonly ec: number; readonly blocks: readonly number[]; readonly align: readonly number[] }
/** By version: correction bytes per block, data bytes of each block, centres of the alignment marks. */
const VERSIONS: readonly Version[] = [
  { ec: 10, blocks: [16], align: [] }, { ec: 16, blocks: [28], align: [6, 18] }, { ec: 26, blocks: [44], align: [6, 22] }, { ec: 18, blocks: [32, 32], align: [6, 26] },
  { ec: 24, blocks: [43, 43], align: [6, 30] }, { ec: 16, blocks: [27, 27, 27, 27], align: [6, 34] }, { ec: 18, blocks: [31, 31, 31, 31], align: [6, 22, 38] },
  { ec: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] }, { ec: 22, blocks: [36, 36, 36, 37, 37], align: [6, 26, 46] }, { ec: 26, blocks: [43, 43, 43, 43, 44], align: [6, 28, 50] },
];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0); }
const times = (a: number, b: number) => (a && b ? EXP[(LOG[a] ?? 0) + (LOG[b] ?? 0)] ?? 0 : 0);

function correction(data: readonly number[], count: number): number[] {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = Array<number>(generator.length + 1).fill(0);
    generator.forEach((g, j) => { next[j] = (next[j] ?? 0) ^ g; next[j + 1] = (next[j + 1] ?? 0) ^ times(g, EXP[i] ?? 0); });
    generator = next;
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i] ?? 0;
    if (lead) generator.forEach((g, j) => { rest[i + j] = (rest[i + j] ?? 0) ^ times(g, lead); });
  }
  return rest.slice(data.length);
}

/** Length, text, padding; then the bytes of all blocks in turn, as readers expect them. */
function codewords(text: Uint8Array, version: number, v: Version): number[] {
  const room = v.blocks.reduce((a, b) => a + b, 0);
  let bits = `0100${text.length.toString(2).padStart(version < 10 ? 8 : 16, "0")}${[...text].map((b) => b.toString(2).padStart(8, "0")).join("")}`;
  bits = bits.padEnd(Math.min(bits.length + 4, room * 8), "0");
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const bytes = (bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2));
  for (let i = 0; bytes.length < room; i++) bytes.push(i % 2 ? 0x11 : 0xec);
  let at = 0;
  const data = v.blocks.map((n) => bytes.slice(at, (at += n)));
  const extra = data.map((d) => correction(d, v.ec));
  const inTurn = (rows: number[][]) => Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => rows.flatMap((r) => (i < r.length ? [r[i] ?? 0] : []))).flat();
  return [...inTurn(data), ...inTurn(extra)];
}

const remainder = (value: number, generator: number, bits: number) => {
  let r = value << bits;
  for (let i = 31; i >= bits; i--) if ((r >>> i) & 1) r ^= generator << (i - bits);
  return (value << bits) | r;
};

type Grid = (boolean | null)[][];
const put = (g: Grid, y: number, x: number, dark: boolean) => { const row = g[y]; if (row && x >= 0 && x < row.length) row[x] = dark; };

/** The parts that are the same for every text of this size. */
function frame(version: number, v: Version): Grid {
  const size = 17 + version * 4;
  const g: Grid = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  for (const [cy, cx] of [[3, 3], [3, size - 4], [size - 4, 3]] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const ring = Math.max(Math.abs(dy), Math.abs(dx)); put(g, cy + dy, cx + dx, ring !== 2 && ring !== 4); }
  }
  for (let i = 8; i < size - 8; i++) { put(g, 6, i, i % 2 === 0); put(g, i, 6, i % 2 === 0); }
  const last = v.align.at(-1) ?? 0;
  for (const cy of v.align) for (const cx of v.align) {
    if ((cy === 6 && (cx === 6 || cx === last)) || (cx === 6 && cy === last)) continue; // the corners hold the big marks
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(g, cy + dy, cx + dx, Math.max(Math.abs(dy), Math.abs(dx)) !== 1);
  }
  if (version >= 7) {
    const info = remainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) { const dark = ((info >>> i) & 1) === 1; const [a, b] = [Math.floor(i / 3), size - 11 + (i % 3)]; put(g, a, b, dark); put(g, b, a, dark); }
  }
  return g;
}

function writeFormat(g: Grid, mask: number): void {
  const size = g.length;
  const info = remainder(mask, 0x537, 10) ^ 0x5412; // correction level M is 00
  for (let i = 0; i < 15; i++) {
    const dark = ((info >>> i) & 1) === 1;
    put(g, i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, 8, dark);
    put(g, 8, i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i, dark);
  }
  put(g, size - 8, 8, true);
}

const MASKS: readonly ((y: number, x: number) => boolean)[] = [
  (y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (_, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0, (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0,
];

function fill(base: Grid, words: readonly number[], mask: number): boolean[][] {
  const g = base.map((row) => [...row]);
  writeFormat(g, mask);
  const free = g.map((row) => row.map((c) => c === null));
  const size = g.length;
  let bit = 0;
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5; // the dotted line has this column
    for (let step = 0; step < size; step++) {
      const y = up ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (!free[y]?.[x]) continue;
        const on = (((words[bit >> 3] ?? 0) >>> (7 - (bit & 7))) & 1) === 1;
        put(g, y, x, on !== (MASKS[mask]?.(y, x) ?? false));
        bit += 1;
      }
    }
    up = !up;
  }
  return g.map((row) => row.map((c) => c === true));
}

/** Long runs, solid squares and an uneven picture are harder to read: fewer points are better. */
function unreadable(g: readonly (readonly boolean[])[]): number {
  let points = 0, dark = 0;
  const cell = (y: number, x: number) => g[y]?.[x];
  for (let a = 0; a < g.length; a++) {
    for (const at of [(b: number) => cell(a, b), (b: number) => cell(b, a)]) {
      for (let b = 0, run = 0; b < g.length; b++) { run = b > 0 && at(b) === at(b - 1) ? run + 1 : 1; points += run === 5 ? 3 : run > 5 ? 1 : 0; }
    }
    for (let b = 0; b < g.length; b++) {
      if (cell(a, b)) dark += 1;
      if (cell(a, b) === cell(a, b + 1) && cell(a, b) === cell(a + 1, b) && cell(a, b) === cell(a + 1, b + 1)) points += 3;
    }
  }
  return points + Math.floor(Math.abs((dark * 100) / (g.length * g.length) - 50) / 5) * 10;
}

/** Rows of dark (true) and light squares, without the quiet edge. Null: the text is too long. */
export function qrCode(text: string): readonly (readonly boolean[])[] | null {
  const bytes = new TextEncoder().encode(text);
  const index = VERSIONS.findIndex((v, i) => v.blocks.reduce((a, b) => a + b, 0) >= bytes.length + (i + 1 < 10 ? 2 : 3));
  const v = VERSIONS[index];
  if (!v) return null;
  const words = codewords(bytes, index + 1, v);
  const base = frame(index + 1, v);
  return MASKS.map((_, mask) => fill(base, words, mask)).reduce((best, next) => (unreadable(next) < unreadable(best) ? next : best));
}

/** One SVG path over a grid of `size` squares. */
export const qrPath = (rows: readonly (readonly boolean[])[]): string => rows.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")).join("")).join("");
