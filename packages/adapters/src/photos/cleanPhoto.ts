// SEC-073: a photo from a stranger is never kept as it came. It must be a JPEG, PNG or WebP by its first bytes; it is
// decoded, turned upright, made smaller and written again as a plain JPEG. That drops EXIF (where and when it was taken,
// which phone) and anything hidden in or after the picture.
// Docs: https://sharp.pixelplumbing.com/api-constructor/ and /api-output/ (metadata is removed unless asked for).
const MAX_SIDE = 1_600;
const MAX_PIXELS = 60_000_000; // phones make 48–50 MP; a small file that unpacks to more is refused
const SECONDS = 15;
/** Decoding uses the threads the rest of the server needs too, so only two photos at a time. */
const LANES = 2;
let busy = 0;
const waiting: (() => void)[] = [];

async function inLane<T>(work: () => Promise<T>): Promise<T> {
  if (busy >= LANES) await new Promise<void>((go) => { waiting.push(go); });
  else busy++;
  try { return await work(); } finally {
    const next = waiting.shift();
    if (next) next(); else busy--;
  }
}

const starts = (b: Uint8Array, at: number, bytes: readonly number[]) => bytes.every((v, i) => b[at + i] === v);
const isPhoto = (b: Uint8Array) => starts(b, 0, [0xff, 0xd8, 0xff]) || starts(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  || (starts(b, 0, [0x52, 0x49, 0x46, 0x46]) && starts(b, 8, [0x57, 0x45, 0x42, 0x50]));

/** The clean JPEG, or null when these bytes are not a photo we can read. */
export async function cleanPhoto(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (!isPhoto(bytes)) return null;
  const { default: sharp } = await import("sharp"); // loaded on first use: most processes never need it
  sharp.concurrency(1);
  return inLane(async () => {
    try {
      return await sharp(bytes, { failOn: "error", limitInputPixels: MAX_PIXELS, autoOrient: true })
        .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).timeout({ seconds: SECONDS }).toBuffer();
    } catch { return null; } // broken, too many pixels, or too slow: the same answer, and nothing about the file in logs
  });
}
