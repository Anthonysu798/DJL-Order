// What a saved address is called. The API keeps free text (40 characters at most) or nothing; the approved design
// offers Home, Work and Other. Home and Work are saved as that word in the person's language, so an assistant can say
// it back; Other takes a name of their own, or none. A label reads as Home or Work whichever of our four languages it
// was saved in, so the picture and the chosen chip stay right after a change of language.
import type { AccountAddress } from "@maple/contracts";

export type LabelKind = "home" | "work" | "other";
export const LABEL_KINDS: readonly LabelKind[] = ["home", "work", "other"];
export const LABEL_MAX = 40;

// Matched, never shown: what is shown is the saved label itself, or the catalog's word for a new one.
const WORDS: Readonly<Record<Exclude<LabelKind, "other">, readonly string[]>> = {
  home: ["home", "maison", "domicile", "家", "住家", "家里", "家裡"],
  work: ["work", "office", "travail", "bureau", "公司", "工作", "办公室", "辦公室"],
};

export function labelKind(label: string | null | undefined): LabelKind {
  const word = (label ?? "").trim().toLocaleLowerCase();
  if (WORDS.home.includes(word)) return "home";
  return WORDS.work.includes(word) ? "work" : "other";
}

/** The choice a new address starts on: Home, then Work, then Other, whichever the person does not have yet. */
export function firstFreeKind(saved: readonly Pick<AccountAddress, "label">[]): LabelKind {
  const taken = new Set(saved.map((a) => labelKind(a.label)));
  if (!taken.has("home")) return "home";
  return taken.has("work") ? "other" : "work";
}

export interface LabelChoice {
  readonly kind: LabelKind;
  /** The person's own name for it; read only when the kind is "other". */
  readonly name: string;
}

export const choiceFrom = (label: string | null | undefined): LabelChoice => {
  const kind = labelKind(label);
  return { kind, name: kind === "other" ? (label ?? "") : "" };
};

/** The label to send. A Home or Work address that stays Home or Work keeps its saved word, whatever the language now is. */
export function labelToSave(choice: LabelChoice, word: (kind: "home" | "work") => string, before: string | null | undefined): string | null {
  if (choice.kind === "other") return choice.name.trim().slice(0, LABEL_MAX) || null;
  const kept = before?.trim();
  return kept && labelKind(kept) === choice.kind ? kept : word(choice.kind);
}

/** "Toronto M5S": the city and the first half of the postal code, which is all a list of addresses shows (06 §7). */
export const areaLine = (a: Pick<AccountAddress, "city" | "postal_code">): string => [a.city.trim(), a.postal_code.trim().slice(0, 3).toUpperCase()].filter(Boolean).join(" ");
