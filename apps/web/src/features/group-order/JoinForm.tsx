// Before joining: who invites, from which restaurant, and the one thing we ask for, a first name.
"use client";
import type { GroupInvitation } from "@maple/contracts";
import { formatCents, formatClock, useLocale, useT, type MessageKey } from "@maple/i18n";
import { AlertCircleIcon, Clock01Icon, Icon, ReceiptDollarIcon, UserGroupIcon } from "@maple/ui";
import { useState, type CSSProperties } from "react";
import { isNameProblem } from "../group-host/index.ts";
import { KitField } from "../shop-kit/index.ts";
import "./styles/group.css";

interface Props { readonly invitation: GroupInvitation; readonly busy: boolean; readonly problem: MessageKey | null; readonly onJoin: (name: string) => void }

export function JoinForm({ invitation, busy, problem, onJoin }: Props) {
  const t = useT();
  const locale = useLocale();
  const [name, setName] = useState("");
  const { organizer_name: organizer, store } = invitation;
  return (
    <main id="main" className="main">
      <div className="go-join">
        <header className="go-join-h rise">
          <span className="wb-tag g"><Icon icon={UserGroupIcon} className="i" />{t("groupOrder.title")}</span>
          <h1>{t("group.friend.invite", { organizer })}</h1>
          <p>{t("group.friend.from", { store: store.name, organizer })}</p>
        </header>
        <div className="wb-card rise" style={{ "--i": 1 } as CSSProperties}>
          <ul className="go-facts">
            <li className="wb-row"><span className="wb-ic" aria-hidden="true"><Icon icon={Clock01Icon} className="i" /></span><span className="wb-tx"><b>{t("group.friend.until", { time: formatClock(new Date(invitation.closes_at), locale, store.timezone) })}</b></span></li>
            {invitation.limit_cents !== null ? <li className="wb-row"><span className="wb-ic" aria-hidden="true"><Icon icon={ReceiptDollarIcon} className="i" /></span><span className="wb-tx"><b>{t("group.friend.limit", { amount: formatCents(invitation.limit_cents, locale) })}</b></span></li> : null}
          </ul>
          <form method="post" className="go-join-f" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onJoin(name.trim()); }}>
            {problem && !isNameProblem(problem) ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(problem)}</span></p> : null}
            <KitField label={t("group.friend.name")} hint={t("group.friend.nameHint")} value={name} required maxLength={40} autoComplete="given-name" error={isNameProblem(problem) && problem ? t(problem) : undefined} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn k d lg press wb-wide" disabled={busy} aria-busy={busy}>{busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("group.friend.join")}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
