// A reason or note a member of staff types (09 §12). It is kept on the audit log, shown back to other staff and written
// into the CSV export, so it is checked like any other text from outside: line breaks and tabs stay; other control
// characters (Postgres refuses NUL, which used to answer 500) and every invisible format character are refused,
// because they can hide or reorder what the next reader sees.
//
// RT-037: an explicit list of format characters left gaps. Tag characters (U+E0000–E007F, which spell a hidden ASCII
// message into the audit log and CSV) and format characters outside the list — soft hyphen U+00AD, the Arabic letter
// mark U+061C (a bidirectional control, exactly what "direction overrides are refused" promised to stop), U+180E, the
// zero-width joiner U+200D — all passed. The class is now every `\p{Cf}` plus the whole plane-14 tag block.
// The commit review then found what `\p{Cf}` still misses: characters that draw nothing but are not "format"
// (variation selectors U+FE00–FE0F and U+E0100–E01EF, the Hangul filler U+3164, the combining grapheme joiner U+034F)
// and the line and paragraph separators U+2028/2029. So: every default-ignorable code point, and both separators.
import { z } from "zod";

const HIDDEN = /[^\P{Cc}\t\n\r]|\p{Cf}|\p{Default_Ignorable_Code_Point}|[\p{Zl}\p{Zp}]|[\u{E0000}-\u{E007F}]/u;
const EVERY_HIDDEN = new RegExp(HIDDEN.source, "gu");

const plainWords = (max: number) => z.string().trim().min(10).max(max).refine((v) => !HIDDEN.test(v), "no hidden characters");
export const StaffNote = plainWords(500);
/** The same rule for the longer notes: how a problem was solved, what a store has to change. */
export const LongStaffNote = plainWords(1000);

/** Why food was stopped. A restaurant in a hurry types this too, so hidden characters (an emoji brings one) are taken
 *  out and never refused: nothing may stand between a person and a food-safety stop. */
export const StopNote = z.string().overwrite((v) => v.replace(EVERY_HIDDEN, "")).trim().min(10).max(1000);
