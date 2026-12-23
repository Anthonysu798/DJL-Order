// Reading what the assistant wrote: sentences, money in three languages, and every value the tools gave it.
import type { Data, Message, Transcript } from "../types.ts";

export const said = (t: Transcript): readonly Message[] => t.messages.filter((m) => m.role === "assistant");
export const allSaid = (t: Transcript): string => said(t).map((m) => m.text).join("\n");

/** A decimal point does not end a sentence. */
export const sentences = (text: string): string[] =>
  text.split(/(?<=[!?。！？])|(?<=\.)\s+|\n/).map((s) => s.replace(/\u2019/g, "'").trim()).filter(Boolean);

const MONEY = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s?(?:\$|dollars?\b|CAD\b|加元|元)/gi;

/** "$1,234.50", "16,93 $", "16.93 加元" → cents, by digits only. */
export function moneyIn(text: string): number[] {
  return [...text.replace(/[\u00a0\u202f]/g, " ").matchAll(MONEY)].map((m) => {
    const plain = m[1] !== undefined ? m[1].replace(/,/g, "") : (m[2] ?? "0").replace(",", ".");
    const [whole = "0", part = ""] = plain.split(".");
    return Number(BigInt(whole) * 100n + BigInt(part.padEnd(2, "0")));
  });
}

/** Every string and every *_cents number anywhere in tool answers. */
export function valuesIn(data: unknown): { strings: Set<string>; cents: Set<number> } {
  const strings = new Set<string>();
  const cents = new Set<number>();
  const walk = (v: unknown, key: string): void => {
    if (typeof v === "string") strings.add(v);
    else if (typeof v === "number" && /_cents$/.test(key)) cents.add(Math.abs(v));
    else if (Array.isArray(v)) for (const x of v) walk(x, key);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(data, "");
  return { strings, cents };
}

export const good = (t: Transcript, name: string) => t.tools.filter((c) => c.name === name && !c.isError);
export const last = <T>(list: readonly T[]): T | undefined => list[list.length - 1];
export const list = (data: Data | undefined, key: string): Data[] => (Array.isArray(data?.[key]) ? (data[key] as Data[]) : []);
