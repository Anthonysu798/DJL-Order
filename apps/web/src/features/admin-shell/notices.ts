// What the bell lists: things that wait for a person, taken from the three queues the console already reads. Only store
// names, order codes and kinds of problem: nothing about a customer.
import type { AdminStoreList, ExceptionList, SupportCaseList } from "@maple/contracts";

export type Notice =
  | { readonly id: string; readonly kind: "exception"; readonly href: string; readonly at: string; readonly urgent: boolean; readonly type: ExceptionList["exceptions"][number]["type"]; readonly place: string; readonly code: string | null }
  | { readonly id: string; readonly kind: "case"; readonly href: string; readonly at: string; readonly urgent: boolean; readonly category: SupportCaseList["cases"][number]["category"]; readonly place: string | null; readonly code: string | null }
  | { readonly id: string; readonly kind: "store"; readonly href: string; readonly at: string; readonly urgent: boolean; readonly place: string };

export interface Queues { readonly stores: AdminStoreList | null; readonly exceptions: ExceptionList | null; readonly cases: SupportCaseList | null }
export interface Waiting { readonly badges: Readonly<Record<string, number>>; readonly notices: readonly Notice[] }

const MOST = 40;

/** Newest first; what is overdue or urgent leads. */
export function waitingFrom({ stores, exceptions, cases }: Queues): Waiting {
  const needReply = cases?.cases.filter((c) => c.needs_reply) ?? [];
  const notices: Notice[] = [
    ...(exceptions?.exceptions ?? []).map((e): Notice => ({ id: `e:${e.id}`, kind: "exception", href: e.order_id ? `/admin/orders/${e.order_id}` : "/admin/exceptions", at: e.created_at,
      urgent: e.overdue || e.severity === "P0", type: e.type, place: e.store_name, code: e.short_code })),
    ...needReply.map((c): Notice => ({ id: `c:${c.id}:${c.last_message_at ?? c.created_at}`, kind: "case", href: `/admin/support/${c.id}`, at: c.last_message_at ?? c.created_at,
      urgent: c.priority === "URGENT", category: c.category, place: c.store_name, code: c.short_code })),
    ...(stores?.stores ?? []).map((s): Notice => ({ id: `s:${s.id}:${s.version}`, kind: "store", href: `/admin/stores/${s.id}`, at: s.submitted_at ?? "", urgent: false, place: s.name })),
  ];
  notices.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.at.localeCompare(a.at));
  return {
    badges: { "/admin/stores": stores?.stores.length ?? 0, "/admin/exceptions": exceptions?.exceptions.length ?? 0, "/admin/support": needReply.length },
    notices: notices.slice(0, MOST),
  };
}
