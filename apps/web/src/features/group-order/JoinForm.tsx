// Before joining: who invites, from which restaurant, and the one thing we ask for, a first name.
"use client";
import type { GroupInvitation } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT, type MessageKey } from "@maple/i18n";
import { Button, Field, Notice } from "@maple/ui";
import { useState } from "react";
import { isNameProblem } from "../group-host/index.ts";
import { TitlePage } from "../plain-page/index.ts";

interface Props { readonly invitation: GroupInvitation; readonly busy: boolean; readonly problem: MessageKey | null; readonly onJoin: (name: string) => void }

export function JoinForm({ invitation, busy, problem, onJoin }: Props) {
  const t = useT();
  const locale = useLocale();
  const [name, setName] = useState("");
  const { organizer_name: organizer, store } = invitation;
  return (
    <TitlePage title={t("group.friend.invite", { organizer })} lead={t("group.friend.from", { store: store.name, organizer })}>
      <ul className="m-tnum flex flex-col gap-1 text-[15px] text-ink">
        <li>{t("group.friend.until", { time: formatClock(new Date(invitation.closes_at), locale, store.timezone) })}</li>
        {invitation.limit_cents !== null ? <li>{t("group.friend.limit", { amount: formatCents(invitation.limit_cents, locale) })}</li> : null}
      </ul>
      <form className="mt-6 flex max-w-[420px] flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onJoin(name.trim()); }}>
        {problem && !isNameProblem(problem) ? <Notice tone="danger" role="alert">{t(problem)}</Notice> : null}
        <Field label={t("group.friend.name")} hint={t("group.friend.nameHint")} value={name} required maxLength={40} autoComplete="given-name" error={isNameProblem(problem) && problem ? t(problem) : undefined} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="primary" size="lg" shape="key" className="w-full" busy={busy}>{t("group.friend.join")}</Button>
      </form>
    </TitlePage>
  );
}
