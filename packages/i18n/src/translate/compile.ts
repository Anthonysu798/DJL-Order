// ICU subset parser. Turns a message into parts once; `compileMessage` caches the result (bounded) and returns null for a
// malformed message so callers can fall back to the raw text. `messageProblem` explains what is wrong (catalog tests).
export interface Arg { readonly kind: "arg"; readonly name: string }
export interface Pound { readonly kind: "pound" }
export interface Choice {
  readonly kind: "plural" | "select";
  readonly name: string;
  readonly options: ReadonlyMap<string, readonly Part[]>;
  readonly other: readonly Part[];
}
export type Part = string | Arg | Pound | Choice;

class MessageSyntaxError extends Error {}

const MAX_CACHED = 4096; // catalogs hold ~1.5k messages per locale; the cap only guards ad-hoc callers
const MAX_LENGTH = 4000;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLURAL_KEY = /^(=\d+|zero|one|two|few|many|other)$/;
const SELECT_KEY = /^[A-Za-z0-9_-]+$/;
const POUND: Pound = { kind: "pound" };
const compiled = new Map<string, readonly Part[] | null>();

/** Index after a quoted run starting at `i` (an apostrophe that escapes `{`, `}` or `#`). */
function skipQuote(src: string, i: number, to: number): number {
  const end = src.indexOf("'", i + 1);
  return end === -1 || end >= to ? to : end + 1;
}

function opensQuote(src: string, i: number, inPlural: boolean): boolean {
  const next = src[i + 1];
  return next === "{" || next === "}" || (inPlural && next === "#");
}

function matchingBrace(src: string, open: number, to: number, inPlural: boolean): number {
  let depth = 0;
  for (let j = open; j < to; j++) {
    const ch = src[j];
    if (ch === "'" && src[j + 1] === "'") { j++; continue; }
    if (ch === "'" && opensQuote(src, j, inPlural)) { j = skipQuote(src, j, to) - 1; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return j;
  }
  throw new MessageSyntaxError(`unclosed "{" at ${open}`);
}

function parseOptions(src: string, from: number, to: number, plural: boolean, inPlural: boolean): Map<string, readonly Part[]> {
  const options = new Map<string, readonly Part[]>();
  let i = from;
  while (i < to) {
    while (i < to && /\s/.test(src[i] ?? "")) i++;
    if (i >= to) break;
    const keyStart = i;
    while (i < to && src[i] !== "{" && !/\s/.test(src[i] ?? "")) i++;
    const key = src.slice(keyStart, i);
    while (i < to && /\s/.test(src[i] ?? "")) i++;
    if (src[i] !== "{") throw new MessageSyntaxError(`option "${key}" has no "{…}" body`);
    if (!(plural ? PLURAL_KEY : SELECT_KEY).test(key)) throw new MessageSyntaxError(`bad option key "${key}"`);
    if (options.has(key)) throw new MessageSyntaxError(`duplicate option "${key}"`);
    const close = matchingBrace(src, i, to, plural || inPlural);
    options.set(key, parse(src, i + 1, close, plural || inPlural));
    i = close + 1;
  }
  return options;
}

function parseArgument(src: string, from: number, to: number, inPlural: boolean): Arg | Choice {
  const body = src.slice(from, to);
  const c1 = body.indexOf(",");
  const name = (c1 === -1 ? body : body.slice(0, c1)).trim();
  if (!NAME.test(name)) throw new MessageSyntaxError(`bad variable name "${name}"`);
  if (c1 === -1) return { kind: "arg", name };
  const c2 = body.indexOf(",", c1 + 1);
  const kind = body.slice(c1 + 1, c2 === -1 ? undefined : c2).trim();
  if (kind !== "plural" && kind !== "select") {
    if (c2 === -1 && (kind === "number" || kind === "")) return { kind: "arg", name };
    throw new MessageSyntaxError(`unsupported argument type "${kind}"`);
  }
  if (c2 === -1) throw new MessageSyntaxError(`${kind} "${name}" has no options`);
  const options = parseOptions(src, from + c2 + 1, to, kind === "plural", inPlural);
  const other = options.get("other");
  if (!other) throw new MessageSyntaxError(`${kind} "${name}" needs an "other" option`);
  return { kind, name, options, other };
}

function parse(src: string, from: number, to: number, inPlural: boolean): Part[] {
  const out: Part[] = [];
  let text = "";
  const flush = () => { if (text) { out.push(text); text = ""; } };
  let i = from;
  while (i < to) {
    const ch = src[i] ?? "";
    if (ch === "'" && src[i + 1] === "'") { text += "'"; i += 2; continue; }
    if (ch === "'" && opensQuote(src, i, inPlural)) {
      const end = skipQuote(src, i, to);
      text += src.slice(i + 1, src[end - 1] === "'" && end - 1 > i ? end - 1 : end);
      i = end;
      continue;
    }
    if (ch === "#" && inPlural) { flush(); out.push(POUND); i++; continue; }
    if (ch === "}") throw new MessageSyntaxError(`unexpected "}" at ${i}`);
    if (ch !== "{") { text += ch; i++; continue; }
    const close = matchingBrace(src, i, to, inPlural);
    flush();
    out.push(parseArgument(src, i + 1, close, inPlural));
    i = close + 1;
  }
  flush();
  return out;
}

/** Parts for a message, or null when it is malformed or absurdly long. Cached. */
export function compileMessage(message: string): readonly Part[] | null {
  const hit = compiled.get(message);
  if (hit !== undefined) return hit;
  let parts: readonly Part[] | null;
  try { parts = message.length > MAX_LENGTH ? null : parse(message, 0, message.length, false); } catch { parts = null; }
  if (compiled.size >= MAX_CACHED) compiled.clear();
  compiled.set(message, parts);
  return parts;
}

/** Why a message does not compile, or null when it is fine. For catalog tests and tooling. */
export function messageProblem(message: string): string | null {
  if (message.length > MAX_LENGTH) return `longer than ${MAX_LENGTH} characters`;
  try { parse(message, 0, message.length, false); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}

/** Every variable a message reads (args, plural and select names), sorted and unique. */
export function messageVariables(message: string): string[] {
  const names = new Set<string>();
  const walk = (parts: readonly Part[]) => {
    for (const p of parts) {
      if (typeof p === "string" || p.kind === "pound") continue;
      names.add(p.name);
      if (p.kind !== "arg") for (const branch of p.options.values()) walk(branch);
    }
  };
  walk(compileMessage(message) ?? []);
  return [...names].sort();
}
