// Who is waiting for DJL Order, by city, and the one email that tells them it opened (EC-003, 09 §3).
"use client";
import type { WaitlistPlace, WaitlistPlaces } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Button, EmptyState, PageBody, Panel, WaitlistIcon } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const keyOf = (p: WaitlistPlace) => `${p.kind}:${p.province}:${p.place_key}`;

function Place({ p, onTell }: { readonly p: WaitlistPlace; readonly onTell: () => void }) {
  const t = useT();
  const locale = useLocale();
  const blocked = p.can_invite ? null : t(p.kind === "CUSTOMER" ? "waitlistConsole.noStores" : "waitlistConsole.signUpOff");
  return (
    <li className="grid items-center gap-x-5 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_9rem_15rem]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium break-words text-ink">{p.place}, {p.province}</span>
        <span className="block text-sm text-ink-subtle">{t("waitlistConsole.since", { date: formatDay(p.since, locale, ADMIN_TIME_ZONE) })}{p.live_stores ? ` · ${t("waitlistConsole.live", { quantity: p.live_stores })}` : ""}</span>
      </span>
      <span className="m-tnum text-[15px] text-ink">{t("waitlistConsole.waiting", { quantity: p.waiting })}</span>
      <span className="md:text-right">{blocked ? <span className="text-sm text-ink-subtle">{blocked}</span> : <Button size="sm" onClick={onTell}>{t("waitlistConsole.tell")}</Button>}</span>
    </li>
  );
}

export function WaitlistView({ initial, theme }: { readonly initial: WaitlistPlaces; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const [places, setPlaces] = useState(initial.places);
  const [asking, setAsking] = useState<WaitlistPlace | null>(null);
  const action = useAdminAction();
  const tell = async (reason: string) => {
    if (!asking) return;
    setPlaces((await apiCall<WaitlistPlaces>("POST", "/v1/admin/waitlist/invite", { kind: asking.kind, province: asking.province, place_key: asking.place_key, reason })).places);
  };
  return (
    <>
      <AdminHeader title={t("waitlistConsole.title")} theme={theme} />
      <PageBody>
        {places.length === 0 ? <Panel><EmptyState icon={WaitlistIcon} title={t("waitlistConsole.empty")} body={t("waitlistConsole.emptyBody")} /></Panel> : null}
        {(["CUSTOMER", "RESTAURANT"] as const).map((kind) => {
          const rows = places.filter((p) => p.kind === kind);
          return rows.length === 0 ? null : (
            <Panel key={kind} title={t(`waitlistConsole.${kind}`)} bodyClassName="px-0 pb-0">
              <ul className="divide-y divide-line border-t border-line">{rows.map((p) => <Place key={keyOf(p)} p={p} onTell={() => setAsking(p)} />)}</ul>
            </Panel>
          );
        })}
      </PageBody>
      {asking ? (
        <ConfirmSheet title={t("waitlistConsole.confirmTitle", { place: asking.place })} effect={t("waitlistConsole.effect", { quantity: Math.min(asking.waiting, 500) })} confirm={t("waitlistConsole.tell")} ask="reason" max={500}
          action={action} onClose={() => setAsking(null)} onConfirm={tell} />
      ) : null}
    </>
  );
}
