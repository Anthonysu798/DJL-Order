// Reads the bell's inbox and keeps it current (09 §17): once when the console opens, again every minute while the page
// is visible, and whenever the person asks. Reads the page makes by itself are marked as background, so an open tab
// nobody touches still times out (09 §1); what a person does (a tab, "show older", marking read) is use of the console.
"use client";
import type { StaffNoticeRead, StaffNoticesMarked } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiCall } from "../api/index.ts";
import { EMPTY, inboxPath, pageOf, withFresh, withOlder, withRead, type Inbox, type View } from "./inbox.ts";
import { BACKGROUND } from "./useWaiting.ts";

const EVERY_MS = 60_000;
const OLD_KEY = "maple.console.read"; // read marks used to live in the browser; nothing reads them any more

export interface InboxState {
  readonly inbox: Inbox; readonly view: View; readonly status: "loading" | "ready" | "failed"; readonly loadingOlder: boolean;
  readonly show: (view: View) => void; readonly refresh: () => void; readonly older: () => void;
  readonly markOne: (id: string) => void; readonly markAll: () => void;
}

export function useInbox(): InboxState {
  const [view, setView] = useState<View>("ALL");
  const [inbox, setInbox] = useState<Inbox>(EMPTY);
  const [status, setStatus] = useState<InboxState["status"]>("loading");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const turn = useRef(0); // answers for a view the person has left are dropped
  const read = useRef<Set<string>>(new Set());
  const now = useRef({ view, inbox });
  now.current = { view, inbox };

  const load = useCallback(async (quiet: boolean) => {
    const mine = turn.current;
    try {
      const fresh = pageOf(await apiCall("GET", inboxPath(now.current.view), undefined, quiet ? BACKGROUND : {}));
      if (mine !== turn.current) return;
      setInbox((shown) => withFresh(shown, fresh, read.current));
      setStatus("ready");
    } catch {
      // Offline, or the session ended: keep what is shown; say so only when there is nothing to show.
      if (mine === turn.current) setStatus((s) => (s === "ready" ? s : "failed"));
    }
  }, []);

  useEffect(() => {
    try { window.localStorage.removeItem(OLD_KEY); } catch { /* private mode: there was nothing to remove */ }
  }, []);
  useEffect(() => {
    void load(true);
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(true); }, EVERY_MS);
    return () => { turn.current += 1; clearInterval(id); };
  }, [view, load]);

  const show = useCallback((next: View) => {
    if (next === now.current.view) return;
    setInbox((shown) => ({ ...EMPTY, unread: shown.unread }));
    setStatus("loading");
    setView(next);
  }, []);

  const older = useCallback(() => {
    const cursor = now.current.inbox.next;
    if (!cursor) return;
    setLoadingOlder(true);
    apiCall("GET", inboxPath(now.current.view, cursor)).then(pageOf)
      .then((page) => setInbox((shown) => withOlder(shown, cursor, page, read.current)), () => undefined) // the button stays; pressing it again asks again
      .finally(() => setLoadingOlder(false));
  }, []);

  const mark = useCallback((body: StaffNoticeRead, ids: readonly string[]) => {
    for (const id of ids) read.current.add(id);
    setInbox((shown) => withRead(shown, "ids" in body ? ids : null));
    apiCall<StaffNoticesMarked | null | undefined>("POST", "/v1/admin/notices/read", body)
      .then((done) => setInbox((shown) => ({ ...shown, unread: done?.unread ?? shown.unread })),
        () => { for (const id of ids) read.current.delete(id); void load(false); }); // not saved: show what the server has
  }, [load]);
  const markOne = useCallback((id: string) => mark({ ids: [id] }, [id]), [mark]);
  const markAll = useCallback(() => {
    const { notices } = now.current.inbox;
    const until = notices[0]?.created_at; // newest first: what arrived after this was never on screen
    if (until) mark({ all: true, until }, notices.filter((n) => !n.read).map((n) => n.id));
  }, [mark]);
  const refresh = useCallback(() => void load(false), [load]);

  return { inbox, view, status, loadingOlder, show, refresh, older, markOne, markAll };
}
