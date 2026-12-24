// The organizer's group order on the cart page: read every few seconds while friends choose, and changed here.
"use client";
import type { CartGroupState, HostedGroup, StartGroupBody, UpdateGroupBody } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePoll } from "../page-poll/index.ts";
import { savedGroupLink, saveGroupLink } from "./groupLink.ts";
import { groupProblem } from "./groupProblem.ts";
import { hostApi, type CartRef } from "./hostApi.ts";

const EVERY_MS = 5_000;

export function useHostedGroup(cart: CartRef | null) {
  const [state, setState] = useState<CartGroupState | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const turn = useRef(0); // an answer that was asked for before a change is old news
  const [cartId, token] = [cart?.cartId ?? null, cart?.token ?? null];

  const read = useCallback(async () => {
    if (!cartId) return;
    const mine = turn.current;
    try {
      const next = await hostApi.read({ cartId, token });
      if (mine === turn.current) setState(next);
    } catch { /* the cart page says when the cart itself is gone or the network is */ }
  }, [cartId, token]);
  useEffect(() => { setLink(cartId ? savedGroupLink(cartId) : null); void read(); }, [cartId, read]);
  usePoll(read, state?.group ? EVERY_MS : null);

  /** True when it worked. */
  const change = async (send: (ref: CartRef) => Promise<HostedGroup & { readonly join_url?: string | null }>): Promise<boolean> => {
    if (!cartId || busy) return false;
    turn.current += 1;
    setBusy(true);
    setProblem(null);
    try {
      const { join_url, ...group } = await send({ cartId, token });
      turn.current += 1;
      setState({ offered: true, group });
      if (join_url) { saveGroupLink(join_url); setLink(join_url); }
      return true;
    } catch (e) {
      setProblem(groupProblem(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return {
    offered: state?.offered ?? false, group: state?.group ?? null, link, busy, problem, clear: () => setProblem(null),
    start: (body: StartGroupBody) => change((c) => hostApi.start(c, body)),
    update: (body: UpdateGroupBody) => change((c) => hostApi.update(c, body)),
    newLink: (keep: readonly string[]) => change((c) => hostApi.newLink(c, keep)),
    remove: (memberId: string) => change((c) => hostApi.remove(c, memberId)),
  };
}
export type HostedGroupFlow = ReturnType<typeof useHostedGroup>;
