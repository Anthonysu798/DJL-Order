// Watches the end of the console session (09 §1). The reads are marked as background: looking at the clock is not
// using the console, so a tab nobody touches still times out. "Stay signed in" is the same read without the mark: a
// real request, which moves the idle end. When the server no longer knows the session (it ran out, or it was ended
// from another device), the person goes to the sign-in page, and nothing of the console stays on screen.
"use client";
import type { StaffSessionEnds } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { endsHere, noticeAt, sameNotice, shouldAsk, TICK_MS, type Ends, type SessionNotice } from "./sessionEnd.ts";
import { BACKGROUND } from "./useWaiting.ts";

/** The sign-in page says why the person is there (`staffSession.ended`); `next` brings them back to the console. */
export const ENDED_HREF = "/sign-in?next=/admin&ended=1";
type Answer = "ok" | "gone" | "unknown";
const gone = (e: unknown): boolean => e instanceof ApiFailure && e.status === 404;

export interface SessionEnd {
  readonly notice: SessionNotice;
  /** True when the session goes on; false when the request did not get through (the caller says so). */
  readonly stay: () => Promise<boolean>;
}

export function useSessionEnd(clock: () => number = Date.now): SessionEnd {
  const [notice, setNotice] = useState<SessionNotice>({ kind: "none" });
  const ends = useRef<Ends | null>(null);
  const askedAt = useRef<number | null>(null);

  const show = useCallback(() => {
    const next = noticeAt(ends.current, clock());
    setNotice((shown) => (sameNotice(shown, next) ? shown : next));
  }, [clock]);

  const ask = useCallback(async (background: boolean): Promise<Answer> => {
    askedAt.current = clock();
    try {
      const wire = await apiCall<StaffSessionEnds>("GET", "/v1/admin/sessions/current", undefined, background ? BACKGROUND : {});
      ends.current = endsHere(wire, clock());
      show();
      return "ok";
    } catch (e) {
      // The console's API answers 404 to a session it no longer knows. Anything else (offline, a busy server) decides nothing.
      if (!gone(e)) return "unknown";
      // 404 is also what an API without this route answers (the web deployed a moment before the API). Only when
      // "who am I" is gone too has the session ended; otherwise nobody is sent away.
      const stillHere = await apiCall("GET", "/v1/admin/me", undefined, BACKGROUND).then(() => true, (x: unknown) => !gone(x));
      if (stillHere) return "unknown";
      window.location.assign(ENDED_HREF);
      return "gone";
    }
  }, [clock, show]);

  useEffect(() => {
    const tick = () => {
      show();
      if (shouldAsk(ends.current, clock(), askedAt.current)) void ask(true);
    };
    tick();
    // Also while the tab is hidden: a console left open in the background must not keep showing what it shows.
    const id = setInterval(tick, TICK_MS);
    return () => { clearInterval(id); };
  }, [ask, clock, show]);

  const stay = useCallback(async () => (await ask(false)) !== "unknown", [ask]);
  return { notice, stay };
}
