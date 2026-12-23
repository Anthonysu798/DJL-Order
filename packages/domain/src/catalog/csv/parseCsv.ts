// Plain CSV reading (RFC 4180) for menu import (specs/02 §5.2). Excel in French writes ";" between columns, some tools
// write tabs, so the separator comes from the header line. One pass over the text, no regular expressions, and no work
// that grows with the cell so far: a 2 MB file made to be slow must read as fast as any other.
import { MAX_CELL_LENGTH } from "./cellValues.ts";

export interface CsvRow {
  /** Line in the file where the row starts, as a spreadsheet numbers it (the header is line 1). */
  readonly line: number;
  readonly cells: readonly string[];
}

/** Far more columns than the template has; the rest of a wider row is ignored. */
const MAX_CELLS = 100;
const SEPARATORS = [",", ";", "\t"] as const;

/** The separator seen most often in the first line, outside quotes. */
function separatorOf(text: string): string {
  const counts = new Map<string, number>(SEPARATORS.map((s) => [s, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/** Rows with their line numbers; blank rows are skipped. Null = a quote is never closed, so no row can be trusted. */
export function parseCsv(input: string, maxRows: number): { readonly rows: readonly CsvRow[]; readonly tooMany: boolean } | null {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const separator = separatorOf(text);
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 0;
  const add = (ch: string) => {
    if (cell === "" && (ch === " " || ch === "\t")) return; // blanks before the text never count
    if (cell.length <= MAX_CELL_LENGTH) cell += ch; // one over the limit is enough for the reader to refuse it
  };
  const endCell = () => {
    if (cells.length < MAX_CELLS) cells.push(cell.length > MAX_CELL_LENGTH ? cell : cell.trim());
    cell = "";
  };
  const endRow = () => {
    endCell();
    line += 1;
    if (cells.some((c) => c !== "")) rows.push({ line, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') add(ch ?? "");
      else if (text[i + 1] === '"') { add('"'); i += 1; }
      else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === separator) endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
      if (rows.length > maxRows) return { rows: rows.slice(0, maxRows), tooMany: true };
    } else add(ch ?? "");
  }
  if (quoted) return null;
  if (cell !== "" || cells.length > 0) endRow();
  return rows.length > maxRows ? { rows: rows.slice(0, maxRows), tooMany: true } : { rows, tooMany: false };
}
