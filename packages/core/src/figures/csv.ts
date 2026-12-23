// Statement cells (09 §7). Text a restaurant typed must not run as a formula when the file opens in a spreadsheet.
const FORMULA = /^[=+\-@\t\r]/;

export function csvText(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One line of a file, every cell made safe. */
export const csvRow = (cells: readonly string[]): string => `${cells.map(csvText).join(",")}\r\n`;

/** 12345n → "123.45". Integer maths only (AGENTS §5). */
export function csvCents(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  return `${cents < 0n ? "-" : ""}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}
