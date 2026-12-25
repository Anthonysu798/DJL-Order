// Who is waiting for DJL Order, by city, and the one email that tells them it opened (EC-003, 09 §3).
"use client";
import type { WaitlistPlace, WaitlistPlaces } from "@maple/contracts";
import { formatCount, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, ListFoot, ListSearch, useAdminAction, useListSearch, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const KINDS = ["CUSTOMER", "RESTAURANT"] as const;
const WORDS: OwnWords = { NOT_FOUND: "waitlistConsole.gone" };
const keyOf = (p: WaitlistPlace) => `${p.kind}:${p.province}:${p.place_key}`;

/** People and places, added up from the rows on the page. */
function useFigures(places: readonly WaitlistPlace[]): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const waiting = (kind: WaitlistPlace["kind"]) => formatCount(places.filter((p) => p.kind === kind).reduce((sum, p) => sum + p.waiting, 0), locale);
  return [
    { label: t("waitlistConsole.figures.customers"), value: waiting("CUSTOMER") },
    { label: t("waitlistConsole.figures.restaurants"), value: waiting("RESTAURANT") },
    { label: t("waitlistConsole.figures.places"), value: formatCount(places.length, locale) },
    { label: t("waitlistConsole.figures.ready"), value: formatCount(places.filter((p) => p.can_invite).length, locale) },
  ];
}

function Place({ p, onTell }: { readonly p: WaitlistPlace; readonly onTell: () => void }) {
  const t = useT();
  const locale = useLocale();
  const blocked = p.can_invite ? null : t(p.kind === "CUSTOMER" ? "waitlistConsole.noStores" : "waitlistConsole.signUpOff");
  return (
    <li className="grid items-center gap-x-5 gap-y-2 py-3.5 md:grid-cols-[minmax(0,1fr)_9rem_15rem]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium break-words text-ink">{p.place}, {p.province}</span>
        <span className="m-tnum block text-sm text-ink-subtle">{t("waitlistConsole.since", { date: formatDay(p.since, locale, ADMIN_TIME_ZONE) })}{p.live_stores ? ` · ${t("waitlistConsole.live", { quantity: p.live_stores })}` : ""}</span>
      </span>
      <span className="m-tnum text-[15px] text-ink md:text-right">{t("waitlistConsole.waiting", { quantity: p.waiting })}</span>
      <span className="md:text-right">{blocked ? <span className="text-sm text-ink-subtle">{blocked}</span> : <Button size="sm" onClick={onTell}>{t("waitlistConsole.tell")}</Button>}</span>
    </li>
  );
}

function PlaceList({ kind, rows, onTell }: { readonly kind: WaitlistPlace["kind"]; readonly rows: readonly WaitlistPlace[]; readonly onTell: (p: WaitlistPlace) => void }) {
  const t = useT();
  const search = useListSearch(rows, (p) => [p.place, `${p.place}, ${p.province}`]);
  return (
    <Panel title={t(`waitlistConsole.${kind}`)} actions={<ListSearch label={t("waitlistConsole.search")} value={search.query} onChange={search.setQuery} />}>
      <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((p) => <Place key={keyOf(p)} p={p} onTell={() => onTell(p)} />)}</ul></ListFoot>
    </Panel>
  );
}

export function WaitlistView({ initial }: { readonly initial: WaitlistPlaces }) {
  const t = useT();
  const [places, setPlaces] = useState(initial.places);
  const [asking, setAsking] = useState<WaitlistPlace | null>(null);
  const action = useAdminAction(undefined, WORDS);
  const figures = useFigures(places);
  const tell = async (reason: string) => {
    if (!asking) return;
    setPlaces((await apiCall<WaitlistPlaces>("POST", "/v1/admin/waitlist/invite", { kind: asking.kind, province: asking.province, place_key: asking.place_key, reason })).places);
  };
  return (
    <>
      <AdminHeader title={t("waitlistConsole.title")} />
      <PageBody>
        {places.length === 0 ? <Panel><ConsoleEmpty art="canada" title={t("waitlistConsole.empty")} body={t("waitlistConsole.emptyBody")} /></Panel> : <FigureStrip figures={figures} />}
        {KINDS.map((kind) => {
          const rows = places.filter((p) => p.kind === kind);
          return rows.length === 0 ? null : <PlaceList key={kind} kind={kind} rows={rows} onTell={setAsking} />;
        })}
      </PageBody>
      {asking ? (
        <ConfirmSheet title={t("waitlistConsole.confirmTitle", { place: asking.place })} effect={t("waitlistConsole.effect", { quantity: Math.min(asking.waiting, 500) })} confirm={t("waitlistConsole.tell")} ask="reason" max={500}
          done={t("waitlistConsole.done")} action={action} onClose={() => setAsking(null)} onConfirm={tell} />
      ) : null}
    </>
  );
}
