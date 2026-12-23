// The queue of offline taps for one store: loaded once, sent in order when live orders are back, one at a time.
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { allRecords, dropRecord, saveRecord } from "../tablet-storage/index.ts";
import { outcomeOf } from "./actionOutcome.ts";
import { postAction, type BoardAction } from "./boardApi.ts";
import { ALL_STORES, decidedOn, type BoardScope } from "./boardModel.ts";
import { lateOutcome, stillKept, type PendingAction } from "./pendingModel.ts";
import type { BoardFeed } from "./useBoardFeed.ts";

/** One more try with the new version when only the charge or the till moved the order, not a person. */
export async function sendAction(order: Pick<BoardOrder, "order_id" | "version">, unchanged: (now: BoardOrder) => boolean, action: BoardAction, key: string): Promise<BoardOrder> {
  return postAction(order, action, key).catch((e: unknown) => {
    const o = outcomeOf(e);
    if (o.kind !== "changed" || !unchanged(o.order)) throw e;
    return postAction(o.order, action, key); // the same tap, so the same key
  });
}

async function loadPending(scope: BoardScope, nowMs: number, userId: string): Promise<PendingAction[]> {
  const all = (await allRecords()) as PendingAction[]; // only this file writes them
  await Promise.all(all.filter((p) => !stillKept(p, nowMs, userId)).map((p) => dropRecord(p.orderId)));
  return all.filter((p) => (scope === ALL_STORES || p.storeId === scope) && stillKept(p, nowMs, userId));
}

export interface PendingQueue {
  readonly pending: ReadonlyMap<string, PendingAction>;
  readonly add: (p: PendingAction) => void;
}

export function usePendingActions(scope: BoardScope, userId: string, feed: BoardFeed, onLate: (kind: "expired" | "moved", code: string) => void): PendingQueue {
  const [pending, setPending] = useState<ReadonlyMap<string, PendingAction>>(new Map());
  const sending = useRef(false);

  useEffect(() => {
    let live = true;
    void loadPending(scope, Date.now(), userId).then((found) => { if (live) setPending(new Map(found.map((p) => [p.orderId, p]))); });
    return () => { live = false; };
  }, [scope, userId]);

  const add = useCallback((p: PendingAction) => {
    setPending((m) => new Map(m).set(p.orderId, p));
    void saveRecord(p);
  }, []);
  const remove = useCallback((orderId: string) => {
    setPending((m) => { const next = new Map(m); next.delete(orderId); return next; });
    void dropRecord(orderId);
  }, []);

  const { connection, revision, replace, refresh } = feed;
  useEffect(() => {
    // `revision` moves with every fresh snapshot, so a queue that failed once is tried again on the next one.
    if (connection !== "live" || pending.size === 0 || sending.current) return;
    sending.current = true;
    void (async () => {
      let sent = 0;
      for (const p of [...pending.values()].sort((a, b) => a.at - b.at)) {
        try {
          replace(await sendAction({ order_id: p.orderId, version: p.version }, (now) => decidedOn(now) === p.seen, p.action, p.key));
        } catch (e) {
          const outcome = outcomeOf(e);
          const late = lateOutcome(outcome);
          if (late === "again") break;
          if (outcome.kind === "changed") replace(outcome.order);
          onLate(late, p.code);
        }
        remove(p.orderId);
        sent += 1;
      }
      sending.current = false;
      if (sent > 0) refresh(); // nothing got through: the next regular snapshot tries again
    })();
  }, [connection, revision, pending, replace, refresh, remove, onLate]);

  return { pending, add };
}
