// The numbers in the side list: how much waits in the three queues the console already reads (stores to review, open
// problems, cases that need a reply). The bell is not built from these any more: it reads the stored inbox (useInbox.ts, 09 §17).
import type { AdminStoreList, ExceptionList, SupportCaseList } from "@maple/contracts";

export interface Queues { readonly stores: AdminStoreList | null; readonly exceptions: ExceptionList | null; readonly cases: SupportCaseList | null }
export interface Waiting { readonly badges: Readonly<Record<string, number>> }

export function waitingFrom({ stores, exceptions, cases }: Queues): Waiting {
  return {
    badges: {
      "/admin/stores": stores?.stores.length ?? 0, "/admin/exceptions": exceptions?.exceptions.length ?? 0,
      "/admin/support": cases?.cases.filter((c) => c.needs_reply).length ?? 0,
    },
  };
}
