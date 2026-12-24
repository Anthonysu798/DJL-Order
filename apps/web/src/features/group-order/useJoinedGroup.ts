// The friends' page: who invites, joining, then the group kept up to date every few seconds while it is on screen.
"use client";
import type { GroupInvitation, GroupLineOperation, JoinedGroup } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { groupProblem } from "../group-host/index.ts";
import { usePoll } from "../page-poll/index.ts";
import { groupApi } from "./groupApi.ts";
import { dropKeyFromAddress, keyFromHash } from "./groupKey.ts";
import { readAgainMs } from "./groupModel.ts";

export type GroupPageState =
  | { readonly kind: "loading" } | { readonly kind: "invalid" } | { readonly kind: "error" }
  | { readonly kind: "invited"; readonly invitation: GroupInvitation; readonly key: string }
  | { readonly kind: "joined"; readonly group: JoinedGroup; /** The last reading failed; this is the one before. */ readonly stale: boolean };

const missing = (e: unknown) => e instanceof ApiFailure && (e.status === 404 || e.status === 400);

export function useJoinedGroup(id: string) {
  const [state, setState] = useState<GroupPageState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const turn = useRef(0); // an answer that was asked for before a change is old news
  const lost = useRef<{ readonly body: string; readonly key: string } | null>(null);

  /** Somebody who joined before goes straight in; anybody else needs the link's key. */
  const open = useCallback(async () => {
    setState({ kind: "loading" });
    const key = keyFromHash(window.location.hash);
    try {
      const group = await groupApi.read(id);
      dropKeyFromAddress();
      setState({ kind: "joined", group, stale: false });
    } catch (e) {
      if (!missing(e)) { setState({ kind: "error" }); return; }
      if (!key) { setState({ kind: "invalid" }); return; }
      await groupApi.look(id, key).then((invitation) => setState({ kind: "invited", invitation, key }), (x: unknown) => setState({ kind: missing(x) ? "invalid" : "error" }));
    }
  }, [id]);
  useEffect(() => { void open(); }, [open]);

  const read = useCallback(async () => {
    const mine = turn.current;
    try {
      const group = await groupApi.read(id);
      if (mine === turn.current) setState({ kind: "joined", group, stale: false });
    } catch (e) {
      if (mine !== turn.current) return;
      setState((now) => (missing(e) ? { kind: "invalid" } : now.kind === "joined" ? { ...now, stale: true } : now)); // taken out by the organizer, or no network
    }
  }, [id]);
  usePoll(read, state.kind === "joined" ? readAgainMs(state.group.stage) : null);

  /** True when it worked. */
  const send = async (work: () => Promise<JoinedGroup>): Promise<boolean> => {
    if (busy) return false;
    turn.current += 1;
    setBusy(true);
    setProblem(null);
    try {
      const group = await work();
      turn.current += 1;
      setState({ kind: "joined", group, stale: false });
      return true;
    } catch (e) {
      turn.current += 1;
      if (e instanceof ApiFailure && e.status === 404) setState({ kind: "invalid" }); // taken out, or closed while they typed a name
      else {
        setProblem(groupProblem(e));
        if (state.kind === "joined") void read(); // closed or sold out meanwhile: show how it is now
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  const join = async (name: string) => {
    if (state.kind !== "invited") return;
    const { key } = state;
    if (await send(() => groupApi.join(id, key, name))) dropKeyFromAddress();
  };
  /** The same change after a lost answer keeps its key, so a dish is never added twice. */
  const change = (operations: readonly GroupLineOperation[]) => send(async () => {
    const body = JSON.stringify(operations);
    const attempt = lost.current?.body === body ? lost.current : { body, key: crypto.randomUUID() };
    lost.current = attempt;
    try {
      const group = await groupApi.change(id, operations, attempt.key);
      lost.current = null;
      return group;
    } catch (e) {
      if (e instanceof ApiFailure && e.status > 0 && e.status < 500) lost.current = null;
      throw e;
    }
  });
  return { state, busy, problem, open, join, change, setDone: (done: boolean) => send(() => groupApi.done(id, done)), clear: () => setProblem(null) };
}
