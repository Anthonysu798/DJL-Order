// What the conversation shows, worked out from the thread the server returned and the report sent during this visit.
// Pure, so it can be tested without a page.
import type { SentReport } from "./useReport.ts";
import type { SupportCase } from "./useSupportThread.ts";

const byOpened = (a: SupportCase, b: SupportCase): number => (a.opened_at < b.opened_at ? -1 : a.opened_at > b.opened_at ? 1 : 0);

/** The report as the customer just sent it, until the thread has it. Nobody can answer it before the server knows it. */
function asCase(sent: SentReport): SupportCase {
  return {
    id: sent.result.case_id, category: sent.category === "ALLERGY_REACTION" ? "ALLERGY" : sent.category, status: "OPEN", opened_at: sent.at,
    description: sent.description, may_reply: false, messages: [],
  };
}

/** Oldest first, as a conversation reads. A report the thread does not have yet goes last: it is the newest. */
export function conversation(cases: readonly SupportCase[], sent: SentReport | null): readonly SupportCase[] {
  const known = [...cases].sort(byOpened);
  return sent && !known.some((c) => c.id === sent.result.case_id) ? [...known, asCase(sent)] : known;
}

/** The report the message box answers: the one they picked if it can still be answered, else the newest that can. */
export function replyTarget(cases: readonly SupportCase[], picked: string | null): SupportCase | null {
  const open = cases.filter((c) => c.may_reply);
  return open.find((c) => c.id === picked) ?? open.at(-1) ?? null;
}

export const staffReplies = (cases: readonly SupportCase[]): number => cases.reduce((n, c) => n + c.messages.filter((m) => m.from_us).length, 0);
/** Reports plus everything said: when it grows, the conversation scrolls to its end. */
export const turnCount = (cases: readonly SupportCase[]): number => cases.reduce((n, c) => n + 1 + c.messages.length, 0);
