// Runs one order action and turns the answer into board state (specs/08 §4.3, §10). The card changes only when the
// server answers (no optimistic state changes on money). A retried tap of the same action on the same order version
// reuses its Idempotency-Key, so a lost response cannot accept or reject twice (AGENTS §5). Without a connection the
// tap is kept on the tablet and sent later (MRC-012).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { toast } from "@maple/ui";
import { useCallback, useRef, useState } from "react";
import { useStore } from "../merchant-shell/index.ts";
import { outcomeOf, type ActionOutcome } from "./actionOutcome.ts";
import type { BoardAction } from "./boardApi.ts";
import { queueableKind, type PendingAction } from "./pendingModel.ts";
import { decidedOn, sameToStaff, type BoardScope } from "./boardModel.ts";
import type { BoardFeed } from "./useBoardFeed.ts";
import { sendAction, usePendingActions } from "./usePendingActions.ts";

interface BoardNotice { readonly tone: "info" | "success" | "danger"; readonly text: string }

export type ActionResult = { readonly ok: true; readonly order: BoardOrder } | { readonly ok: false; readonly outcome: ActionOutcome };

export interface BoardActions {
  /** Order id with a request in flight; its buttons show busy and block double taps. */
  readonly busyId: string | null;
  /** Taps made offline, by order id; the card shows them as not sent yet. */
  readonly pending: ReadonlyMap<string, PendingAction>;
  readonly run: (order: BoardOrder, action: BoardAction) => Promise<ActionResult>;
}

function doneKey(action: BoardAction) {
  switch (action.kind) {
    case "accept": case "accept-with-changes": return "board.done.accepted";
    case "reject": return "board.done.rejected";
    case "ready": return "board.done.ready";
    case "handover-override": return "board.done.handedOver";
    case "cancel-request": return action.approve ? "board.done.canceled" : "board.done.updated";
    default: return "board.done.updated";
  }
}

/** What happened is said in the corner of the screen, over whatever sheet is open (docs/DESIGN.md, Messages). */
const say = (n: BoardNotice | null) => { if (n) toast({ tone: n.tone, title: n.text }); };

export function useBoardActions(scope: BoardScope, feed: BoardFeed): BoardActions {
  const t = useT();
  const { userId } = useStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const onLate = useCallback((kind: "expired" | "moved", code: string) =>
    say({ tone: kind === "expired" ? "danger" : "info", text: t(kind === "expired" ? "board.notices.lateExpired" : "board.notices.changed", { code }) }), [t]);
  const { pending, add } = usePendingActions(scope, userId, feed, onLate);

  const noticeFor = useCallback((o: ActionOutcome, code: string): BoardNotice | null => {
    switch (o.kind) {
      case "changed": return { tone: "info", text: o.acceptedBy ? t("board.notices.acceptedBy", { code, name: o.acceptedBy }) : t("board.notices.changed", { code }) };
      case "gone": return { tone: "info", text: t("board.notices.gone") };
      case "invalid": return { tone: "info", text: t("board.notices.invalid") };
      case "stopped": return { tone: "danger", text: t("safety.stop.holdBack") };
      case "role": return { tone: "danger", text: t("shell.errors.roleNotAllowed") };
      case "stepUp": return { tone: "danger", text: t("board.notices.stepUp") };
      case "offline": return { tone: "danger", text: t("board.connection.offline") };
      case "failed": return { tone: "danger", text: t("shell.errors.actionFailed") };
      case "tooLarge": return null; // the changes sheet explains it in place and offers Reject
    }
  }, [t]);

  const run = useCallback(async (order: BoardOrder, action: BoardAction): Promise<ActionResult> => {
    const intent = `${order.order_id}:${order.version}:${JSON.stringify(action)}`;
    const key = keys.current.get(intent) ?? crypto.randomUUID();
    keys.current.set(intent, key);
    setBusyId(order.order_id);
    try {
      const next = await sendAction(order, (now) => sameToStaff(now, order), action, key);
      keys.current.delete(intent);
      feed.replace(next);
      feed.refresh();
      say({ tone: "success", text: t(doneKey(action), { code: order.short_code }) });
      return { ok: true, order: next };
    } catch (e) {
      const outcome = outcomeOf(e);
      if (outcome.kind === "offline" && queueableKind(action.kind)) {
        add({ orderId: order.order_id, by: userId, storeId: order.store_id, code: order.short_code, version: order.version, seen: decidedOn(order), action, key, at: Date.now() });
        say({ tone: "info", text: t("board.notices.queued") });
        return { ok: true, order };
      }
      if (outcome.kind === "changed") feed.replace(outcome.order);
      if (outcome.kind !== "offline" && outcome.kind !== "failed") keys.current.delete(intent); // settled: a new tap is a new intent
      if (outcome.kind === "gone" || outcome.kind === "invalid" || outcome.kind === "stopped" || outcome.kind === "changed") feed.refresh();
      // EC-082: naming the colleague only helps someone who was still looking at a new order.
      say(noticeFor(outcome.kind === "changed" && order.status !== "PLACED" ? { ...outcome, acceptedBy: null } : outcome, order.short_code));
      return { ok: false, outcome };
    } finally {
      setBusyId(null);
    }
  }, [feed, noticeFor, add, t, userId]);

  return { busyId, pending, run };
}
