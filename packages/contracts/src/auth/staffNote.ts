// A reason or note a member of staff types (09 §12). It is kept on the audit log, shown back to other staff and written
// into the CSV export, so it is checked like any other text from outside: line breaks and tabs stay; other control
// characters (Postgres refuses NUL, which used to answer 500), zero-width spaces and direction overrides are refused,
// because they can hide or reorder what the next reader sees.
import { z } from "zod";

const HIDDEN = /[^\P{Cc}\t\n\r]|[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;

export const StaffNote = z.string().trim().min(10).max(500).refine((v) => !HIDDEN.test(v), "no hidden characters");
