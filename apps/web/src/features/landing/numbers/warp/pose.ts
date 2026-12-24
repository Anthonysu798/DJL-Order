// Where a card stands on the ring, how the ring turns, and the light a card throws (Warp Carousel by Louis Studios, adapted).
export const CARD_WIDTH = 256, CARD_HEIGHT = 320, FOCAL = 734.103;
/** Centre x, depth behind the front, turn. */
export type Pose = readonly [number, number, number];
const G = { qA: 0.46401, XLA: 165.774, zA: 35.354, psiA: 1.44638, a1: 1.31454, a2: 1.10948, qB: 0.74999, XB: 204.525, ZB: 355.405, bB: 0.69311, bE: 0.04614, vC: 203.134, aC: 229.26, kB: 0.01087, bP: 0.99129, qPR: 1.01828, bPL: 1.0092, qPL: 1.07139 };
const HALF = CARD_WIDTH / 2, SPREAD = G.qB - G.qA;
const rise = (t: number) => 2 * t ** 3 - 3 * t ** 2 + 1, set = (t: number) => t ** 3 - 2 * t ** 2 + t;

/** The outer edge of a card that has left the front: it swings out, then slides along the back. */
function hinge(a: number): readonly [number, number] {
  if (a > G.qB) { const d = a - G.qB; return [G.XB + G.vC * d + G.aC * d * d, G.ZB]; }
  const t = (a - G.qA) / SPREAD, turn = (G.psiA * G.a2) / G.qA, sin = Math.sin(G.psiA), cos = Math.cos(G.psiA);
  const dx = ((G.XLA + HALF) * G.a1) / G.qA - CARD_WIDTH * sin * turn, dz = (G.zA * 4) / G.qA + CARD_WIDTH * cos * turn;
  const x = rise(t) * (G.XLA + CARD_WIDTH * cos) + set(t) * SPREAD * dx * G.bB + (1 - rise(t)) * G.XB + (t ** 3 - t ** 2) * SPREAD * G.vC * G.bE;
  return [x, rise(t) * (G.zA + CARD_WIDTH * sin) + set(t) * SPREAD * dz * G.bB + (1 - rise(t)) * G.ZB];
}

/** Pose at ring offset q: 0 in front, +1 to the right, -1 to the left. */
export function poseAt(offset: number): Pose {
  const q = Math.abs(offset) < 1 ? offset - G.kB * Math.sin(Math.PI * offset) ** 2 : offset, s = q < 0 ? -1 : 1, a = Math.abs(q);
  if (a <= G.qA) {
    const t = a / G.qA, psi = G.psiA * t ** G.a2;
    return [s * (-HALF + (G.XLA + HALF) * t ** G.a1 + HALF * Math.cos(psi)), G.zA * t ** 4 + HALF * Math.sin(psi), s * psi];
  }
  const [x, z] = hinge(a), end = (s < 0 ? G.qPL : G.qPR) - G.qA, t = Math.min(1, (a - G.qA) / end);
  const psi = rise(t) * G.psiA + set(t) * end * ((G.psiA * G.a2) / G.qA) * (s < 0 ? G.bPL : G.bP) + (1 - rise(t)) * Math.PI;
  return [s * (x - HALF * Math.cos(psi)), z - HALF * Math.sin(psi), s * psi];
}

/** One turn, as [frame, progress]: quick through the middle, then a long settling. */
const CURVE: readonly (readonly [number, number])[] = [[0, 0], [3, 0.010875], [6, 0.060345], [8, 0.112745], [10, 0.177465], [11, 0.21627], [12, 0.25718], [13, 0.2976], [14, 0.33755], [16, 0.415995], [18, 0.48545], [21, 0.563345], [25, 0.63979], [30, 0.704875], [36, 0.767805], [45, 0.841925], [55, 0.895915], [70, 0.945955], [88, 0.976165], [110, 1]];
export const TURN_FRAMES = 110;
const KNEE = 80;

function spin(frame: number): number {
  if (frame <= 0) return 0;
  const at = CURVE.findIndex(([f]) => f >= frame), to = CURVE[at], from = CURVE[at - 1];
  if (!to || !from) return 1;
  return from[1] + ((to[1] - from[1]) * (frame - from[0])) / (to[0] - from[0]);
}
/** The same turn in `total` frames: the quick part keeps its timing, only the settling stretches. */
export function spinIn(frame: number, total: number): number {
  if (total <= TURN_FRAMES || frame <= KNEE) return spin(frame);
  return spin(KNEE + ((frame - KNEE) * (TURN_FRAMES - KNEE)) / (total - KNEE));
}

/** The soft light above and below a card that faces you: centre, half width, strength. */
export function glowOf([x, z, turn]: Pose): readonly [number, number, number] {
  const c = Math.cos(turn), sn = Math.sin(turn), depth = FOCAL + z;
  if (c <= 0.02) return [0, 1, 0];
  const near = depth - 0.5 * CARD_WIDTH * Math.abs(sn);
  let m = 0, mx = 0, mxx = 0;
  for (let u = -360; u <= 360; u += 3) {
    const window = Math.exp(-((Math.abs(u - 9) / 138) ** 4)), k = u / 1.8 / FOCAL, den = sn * k - c;
    if (window < 0.003 || Math.abs(den) < 1e-4) continue;
    const s = (x - depth * k) / den, t = depth + s * sn;
    if (t < 4 || k * t * sn - t * c >= 0) continue;
    const soft = Math.min(Math.abs((depth * c - x * sn) / (den * den) / FOCAL) * 2.2, 40) + 0.5, cover = Math.max(0, Math.min(1, (HALF - Math.abs(s)) / soft + 0.5));
    const w = cover * Math.min(1, FOCAL / t) ** 2 * Math.exp(-((Math.max(t - near, 0) / 36) ** 1.5)) * c * window;
    m += w; mx += w * u; mxx += w * u * u;
  }
  if (m < 0.5) return [0, 1, 0];
  const centre = mx / m, r = Math.max(6, Math.sqrt(Math.max(1, mxx / m - centre * centre)) / 0.581);
  return [centre, r, (m * 3) / (1.813 * r)];
}
