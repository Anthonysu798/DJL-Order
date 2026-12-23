// The link to /waitlist carries at most a city: never a postal code or a neighbourhood (AGENTS §5 Privacy).
const CITY = /^\p{L}(?:[\p{L}\p{M}'’ -]|\.(?= )){1,39}$/u;

/** "King West, Toronto" and "Downtown Toronto" → "Toronto". Anything that isn't plainly a city name → "". */
export function cityOf(label: string | null | undefined): string {
  const last = label?.split(",").at(-1)?.trim().replace(/^Downtown /, "") ?? "";
  return CITY.test(last) ? last : "";
}

export function waitlistHref(label: string | null | undefined): string {
  const city = cityOf(label);
  return city ? `/waitlist?city=${encodeURIComponent(city)}` : "/waitlist";
}
