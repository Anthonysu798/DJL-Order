// Moves a row that scrolls sideways by one step, for the round arrow buttons beside it. Gliding is skipped for a
// person who asked for less motion.
export function scrollRow(row: HTMLElement | null, step: number): void {
  if (!row) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.scrollBy({ left: step, behavior: calm ? "auto" : "smooth" });
}
