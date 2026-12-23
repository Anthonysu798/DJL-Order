// The live board snapshot (specs/08 §4.6): first read on the server, then kept fresh by the SSE tail (refetch on
// every order frame), a 30 s poll (10 s while the stream is down) and a refetch when the tablet comes back online.
// Offline = the stream is down AND the last snapshot read failed (or the browser says offline).
"use client";
import type { BoardOrder, BoardResponse } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { fetchBoard } from "./boardApi.ts";
import { upsertLive, type BoardScope } from "./boardModel.ts";
import { laterEventId, useStoreEvents } from "./useStoreEvents.ts";

export type Connection = "live" | "reconnecting" | "offline";

export interface BoardFeed {
  readonly data: BoardResponse | null;
  readonly loadFailed: boolean;
  readonly connection: Connection;
  /** server clock − device clock, so countdowns follow the server's deadline even on a tablet with a wrong clock. */
  readonly clockOffsetMs: number;
  /** Bumps on every fresh snapshot; the history tabs refetch when it changes. */
  readonly revision: number;
  readonly updatedAtMs: number | null;
  readonly refresh: () => void;
  readonly replace: (order: BoardOrder) => void;
}

const POLL_MS = 30_000;
const POLL_DOWN_MS = 10_000;
const COALESCE_MS = 250;

export function useBoardFeed(scope: BoardScope, initial: BoardResponse | null): BoardFeed {
  const online = useOnline();
  const [data, setData] = useState(initial);
  const [loadFailed, setLoadFailed] = useState(false);
  const [clockOffsetMs, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [updatedAtMs, setUpdatedAt] = useState<number | null>(null);
  const lastEventId = useRef(initial?.last_event_id ?? "0");
  const seq = useRef(0);
  const pending = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const snap = await fetchBoard(scope, "live");
      if (mine !== seq.current) return; // a newer read is on its way; never show an older snapshot over it
      const now = Date.now();
      lastEventId.current = laterEventId(lastEventId.current, snap.last_event_id);
      setData(snap);
      setOffset(Date.parse(snap.server_time) - now);
      setUpdatedAt(now);
      setLoadFailed(false);
      setRevision((r) => r + 1);
    } catch {
      if (mine === seq.current) setLoadFailed(true);
    }
  }, [scope]);

  const refresh = useCallback(() => {
    window.clearTimeout(pending.current);
    pending.current = window.setTimeout(() => void load(), COALESCE_MS); // a burst of frames → one read
  }, [load]);

  const stream = useStoreEvents(scope, lastEventId, refresh);

  useEffect(() => {
    if (initial) {
      setOffset(Date.parse(initial.server_time) - Date.now());
      setUpdatedAt(Date.now());
    } else void load();
  }, [initial, load]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), stream === "down" ? POLL_DOWN_MS : POLL_MS);
    return () => window.clearInterval(id);
  }, [load, stream]);

  useEffect(() => { if (online) refresh(); }, [online, refresh]);
  useEffect(() => () => window.clearTimeout(pending.current), []);

  const replace = useCallback((order: BoardOrder) => {
    setData((d) => (d ? { ...d, orders: upsertLive(d.orders, order) } : d));
  }, []);

  const connection: Connection = !online || (stream === "down" && loadFailed) ? "offline" : stream === "down" ? "reconnecting" : "live";
  return { data, loadFailed, connection, clockOffsetMs, revision, updatedAtMs, refresh, replace };
}
