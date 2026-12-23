// SSE tail of the store's order timeline (specs/08 §4.6). Frames carry ids only; on any order frame the board
// re-reads its snapshot. Missing heartbeats for 30 s, an error or the server's 5-minute close → reconnect with
// backoff (1, 2, 5, 10 s), resuming after the last event id, and resync the snapshot.
"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ALL_STORES, type BoardScope } from "./boardModel.ts";

export type StreamState = "connecting" | "open" | "down";

const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000] as const;
const SILENCE_MS = 30_000;
const ORDER_FRAMES = ["order.placed", "order.updated", "order.canceled", "store.updated"] as const;

/** Event ids are increasing integers sent as strings; compare as numbers without floats. */
export function laterEventId(a: string, b: string): string {
  if (!/^\d+$/.test(b)) return a;
  if (!/^\d+$/.test(a)) return b;
  return BigInt(b) > BigInt(a) ? b : a;
}

export function useStoreEvents(scope: BoardScope, lastEventId: RefObject<string>, onChange: () => void): StreamState {
  const [state, setState] = useState<StreamState>("connecting");
  const changed = useRef(onChange);
  useEffect(() => { changed.current = onChange; }, [onChange]);

  useEffect(() => {
    let source: EventSource | null = null;
    let attempt = 0;
    let closed = false;
    let retry: number | undefined;
    let silence: number | undefined;

    const watch = () => { window.clearTimeout(silence); silence = window.setTimeout(restart, SILENCE_MS); };
    function restart() {
      if (closed) return;
      source?.close();
      source = null;
      window.clearTimeout(silence);
      setState("down");
      changed.current(); // resync from the snapshot while the stream is away
      const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
      attempt += 1;
      window.clearTimeout(retry);
      retry = window.setTimeout(open, wait);
    }
    function open() {
      if (closed) return;
      const after = encodeURIComponent(lastEventId.current);
      const es = new EventSource(`/v1/merchant/${scope === ALL_STORES ? "" : `stores/${encodeURIComponent(scope)}/`}events?after=${after}`, { withCredentials: true });
      source = es;
      es.onopen = () => { attempt = 0; setState("open"); watch(); changed.current(); };
      // We own the backoff: EventSource's built-in retry would hammer a down API every few seconds.
      es.onerror = () => { if (source === es) restart(); };
      const onFrame = (ev: MessageEvent<string>) => {
        watch();
        if (ev.lastEventId) lastEventId.current = laterEventId(lastEventId.current, ev.lastEventId);
        changed.current();
      };
      for (const type of ORDER_FRAMES) es.addEventListener(type, onFrame);
      es.addEventListener("heartbeat", watch);
    }

    open();
    return () => {
      closed = true;
      source?.close();
      window.clearTimeout(retry);
      window.clearTimeout(silence);
    };
  }, [scope, lastEventId]);

  return state;
}
