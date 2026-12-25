// /admin/sessions (09 §1, SEC-013): where this member of staff is signed in, and the way to end one session or all the
// others. Only their own: the API answers 404 for anybody else's. Ending the session in use is a sign-out.
"use client";
import type { StaffSession, StaffSessionList } from "@maple/contracts";
import { formatClock, formatCount, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel, toast } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sayDone, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, ConsoleProblem, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { ApiFailure, apiCall } from "../api/index.ts";
import { clearRecords } from "../tablet-storage/index.ts";
import { SessionRow, useDeviceName } from "./SessionRow.tsx";
import { SignOutOthers } from "./SignOutOthers.tsx";

const LIST = "/v1/admin/sessions";
const gone = (e: unknown) => e instanceof ApiFailure && e.status === 404;

/** How many are open, how many of them elsewhere, the oldest sign-in, and when the one in use ends. */
function useFigures(sessions: readonly StaffSession[]): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const current = sessions.find((s) => s.current);
  const oldest = sessions.reduce<StaffSession | null>((first, s) => (first === null || Date.parse(s.created_at) < Date.parse(first.created_at) ? s : first), null);
  return [
    { label: t("staffConsole.sessions.figures.open"), value: formatCount(sessions.length, locale) },
    { label: t("staffConsole.sessions.figures.others"), value: formatCount(sessions.filter((s) => !s.current).length, locale) },
    ...(oldest ? [{ label: t("staffConsole.sessions.figures.oldest"), value: formatDay(oldest.created_at, locale, ADMIN_TIME_ZONE), note: formatClock(oldest.created_at, locale, ADMIN_TIME_ZONE) }] : []),
    ...(current ? [{ label: t("staffConsole.sessions.figures.ends"), value: formatClock(current.expires_at, locale, ADMIN_TIME_ZONE), note: formatDay(current.expires_at, locale, ADMIN_TIME_ZONE) }] : []),
  ];
}

export function SessionsView({ initial }: { readonly initial: StaffSessionList }) {
  const t = useT();
  const router = useRouter();
  const nameOf = useDeviceName();
  const [sessions, setSessions] = useState(initial.sessions);
  const [target, setTarget] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState(false);
  const action = useAdminAction();
  // The server read the list again (after a retry): that is the newest word.
  useEffect(() => { setSessions(initial.sessions); setProblem(false); }, [initial]);
  const figures = useFigures(sessions);
  const others = sessions.filter((s) => !s.current).length;

  const reload = async () => setSessions((await apiCall<StaffSessionList>("GET", LIST)).sessions);
  const without = (drop: (s: StaffSession) => boolean) => {
    setSessions((now) => now.filter((s) => !drop(s)));
    void reload().catch(() => undefined); // the change is made; the list catches up on the next look
  };
  // The cookies are gone with the session: the same way out as "Sign out" (admin-shell/useSignOut).
  const leave = async () => {
    setLeaving(true);
    await clearRecords().catch(() => undefined);
    router.replace("/sign-in");
    router.refresh();
  };
  // 404: it ended by itself or was ended elsewhere. Nothing was changed here, so read the list again and say so. If
  // that read fails too, this session may be the one that ended: the retry asks the server, which sends to sign-in.
  const alreadyEnded = async () => {
    try {
      await reload();
      toast({ tone: "info", title: t("staffConsole.sessions.alreadyEnded") });
    } catch {
      setProblem(true);
    }
  };
  const end = async (s: StaffSession) => {
    setTarget(s.id);
    let missing = false;
    const ok = await action.run(async () => {
      try { await apiCall<undefined>("DELETE", `${LIST}/${s.id}`); } catch (e) { if (!gone(e)) throw e; missing = true; }
    });
    if (!ok) return;
    if (missing) return alreadyEnded();
    if (s.current) return leave();
    sayDone(t("staffConsole.sessions.didOne", { device: nameOf(s.user_agent) }));
    without((x) => x.id === s.id);
  };
  const retry = () => { void reload().then(() => setProblem(false), () => router.refresh()); };

  if (problem) return <ConsoleProblem onRetry={retry} />;
  const locked = action.busy || leaving;
  return (
    <>
      <AdminHeader title={t("staffConsole.nav.sessions")} subtitle={t("staffConsole.sessions.lead")}
        actions={<Button variant="primary" disabled={others === 0 || locked} onClick={() => { action.clear(); setAsking(true); }}>{t("staffConsole.sessions.signOutOthers")}</Button>} />
      <PageBody>
        <FigureStrip figures={figures} />
        <Panel title={t("staffConsole.sessions.list")}>
          {sessions.length === 0 ? <ConsoleEmpty art="ticket" title={t("staffConsole.sessions.empty")} /> : (
            <ul className="-mt-2 divide-y divide-line" aria-busy={locked || undefined}>
              {sessions.map((s) => (
                <SessionRow key={s.id} s={s} busy={(action.busy || leaving) && target === s.id} locked={locked} fault={target === s.id && !action.busy ? action.error : null} onEnd={() => void end(s)} />
              ))}
            </ul>
          )}
        </Panel>
        <p className="max-w-[72ch] text-sm text-ink-subtle">{t("staffConsole.sessions.note")}</p>
      </PageBody>
      {asking ? <SignOutOthers count={others} onClose={() => setAsking(false)} onDone={() => { setAsking(false); without((s) => !s.current); }} /> : null}
    </>
  );
}
