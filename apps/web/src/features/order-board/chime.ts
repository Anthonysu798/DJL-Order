// New-order chime (specs/08 §4.3): short rising tones made with Web Audio, so there is no sound file to fetch, cache or
// block by CSP. Once per arrival; the louder pattern rings again while an order has waited over a minute (08 §4.4).
type Tone = readonly [frequency: number, offset: number];
const ARRIVAL: readonly Tone[] = [[880, 0], [1320, 0.18]];
const WAITING: readonly Tone[] = [[988, 0], [1480, 0.16], [988, 0.4], [1480, 0.56]];

export function playChime(ctx: AudioContext, pattern: "arrival" | "waiting" = "arrival"): void {
  const start = ctx.currentTime + 0.02;
  const peak = pattern === "waiting" ? 0.75 : 0.4;
  for (const [frequency, offset] of pattern === "waiting" ? WAITING : ARRIVAL) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    const at = start + offset;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.34);
  }
}
