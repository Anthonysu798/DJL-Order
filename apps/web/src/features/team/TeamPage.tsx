// /m/team (08 §2, §7). Destructive removal goes through a confirm sheet whose button repeats the action (08 §11).
"use client";
import type { PendingInvite, TeamResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, EmptyState, PageBody, Panel, Sheet, TeamIcon } from "@maple/ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { InviteForm } from "./InviteForm.tsx";
import { TeamList } from "./TeamList.tsx";

type Member = TeamResponse["members"][number];
type Target = { kind: "member"; m: Member } | { kind: "invite"; i: PendingInvite };

export function TeamPage({ theme, initial, meId }: { readonly theme: "light" | "dark" | "system"; readonly initial: TeamResponse; readonly meId: string }) {
  const t = useT();
  const { view, role } = useStore();
  const [team, setTeam] = useState(initial);
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const base = `/v1/merchant/stores/${view.id}` as const;
  const owners = team.members.filter((m) => m.role === "OWNER").length;
  const canRemove = (m: Member) => role === "OWNER" && !(m.role === "OWNER" && owners <= 1);
  const name = (x: Target) => (x.kind === "member" ? x.m.display_name ?? x.m.email_masked : x.i.email_masked);

  async function confirmRemove() {
    if (!target) return;
    setBusy(true);
    try {
      if (target.kind === "member") await apiCall("DELETE", `${base}/members/${target.m.user_id}`);
      else await apiCall("DELETE", `${base}/invites/${target.i.id}`);
      setTeam(await apiCall<TeamResponse>("GET", `${base}/members`));
      setTarget(null);
    } catch (e) {
      const code = e instanceof ApiFailure ? (e.details["reason"] === "LAST_OWNER" ? "LAST_OWNER" : e.code) : "INTERNAL";
      setNotice({ tone: "danger", text: code === "LAST_OWNER" ? t("team.remove.lastOwner") : code === "ROLE_NOT_ALLOWED" ? t("team.errors.roleNotAllowed") : t("shell.errors.actionFailed") });
      setTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <MerchantHeader title={t("team.title")} theme={theme} />
      <PageBody>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:items-start">
          <Panel title={t("team.members")} description={t("team.membersHint")} bodyClassName="p-0">
            <TeamList team={team} meId={meId} timeZone={view.timezone} canRemove={canRemove} canRevoke={role !== "STAFF"}
              onRemove={(m) => setTarget({ kind: "member", m })} onRevoke={(i) => setTarget({ kind: "invite", i })} />
            {team.members.length <= 1 && team.invites.length === 0 ? <div className="border-t border-line"><EmptyState compact icon={TeamIcon} title={t("team.empty")} /></div> : null}
          </Panel>
          {role !== "STAFF" ? (
            <Panel title={t("team.invite.title")} className="xl:sticky xl:top-20">
              <InviteForm storeId={view.id} myRole={role} onInvited={(r, email) => {
                setTeam((tm) => ({ ...tm, invites: [...tm.invites.filter((i) => i.id !== r.invite.id), r.invite] }));
                setNotice({ tone: "info", text: t("team.invite.sent", { email }) });
              }} />
            </Panel>
          ) : <Banner tone="info">{t("shell.errors.roleNotAllowed")}</Banner>}
        </div>
      </PageBody>
      <Sheet open={target !== null} onOpenChange={(o) => !o && setTarget(null)} side="center" closeLabel={t("common.actions.close")}
        title={target ? t("team.remove.confirm", { name: name(target) }) : ""} description={t("team.remove.body")}
        footer={<>
          <Button variant="ghost" onClick={() => setTarget(null)}>{t("common.actions.cancel")}</Button>
          <Button variant="danger" busy={busy} onClick={() => void confirmRemove()}>{target ? t("team.remove.confirm", { name: name(target) }) : ""}</Button>
        </>}>
        <span />
      </Sheet>
    </>
  );
}
