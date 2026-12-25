// One store for a reviewer (specs/09 §2): what to compare with the outside world on the left; beside it, and staying in
// view while the page scrolls, the decision, the reviewer's own ticks and what is still open.
"use client";
import type { AdminStoreAction, AdminStoreDetail, ReviewCheckKey } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, BackIcon, Banner, CheckCircleIcon, cx, Icon, PageBody, Panel, StatusChip } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sayDone, useAdminAction } from "../admin-actions/index.ts";
import { AdminHeader, useAdminRole } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { JoinedVia } from "./JoinedVia.tsx";
import { PermitReview } from "./PermitReview.tsx";
import { ReviewChecks } from "./ReviewChecks.tsx";
import { SafetyStops } from "./SafetyStops.tsx";
import { decisionsFor, StoreDecision } from "./StoreDecision.tsx";
import { SamplePrices, StoreFacts } from "./StoreFacts.tsx";
import { STORE_TABS } from "./tabs.ts";

const SIDE = "flex min-w-0 flex-col gap-6 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto";

function Blockers({ store }: { readonly store: AdminStoreDetail }) {
  const t = useT();
  return (
    <Panel title={t("admin.stores.blockers")} description={t("admin.stores.automatic")}>
      {store.blockers.length === 0 ? (
        <p className="flex items-center gap-2 text-[15px] text-success"><Icon icon={CheckCircleIcon} size={18} />{t("admin.stores.noBlockers")}</p>
      ) : (
        <ul className="-my-2.5 divide-y divide-line">
          {store.blockers.map((b) => <li key={b} className="flex items-center gap-2.5 py-2.5 text-[15px] text-ink"><Icon icon={AlertIcon} size={17} className="shrink-0 text-warning" />{t(`onboarding.blocker.${b}`)}</li>)}
        </ul>
      )}
    </Panel>
  );
}

function StatusNow({ store }: { readonly store: AdminStoreDetail }) {
  const t = useT();
  const known = STORE_TABS.find((s) => s === store.status);
  return known ? <StatusChip tone={known === "LIVE" ? "success" : known === "READY_FOR_REVIEW" ? "warning" : "danger"}>{t(`admin.stores.tabs.${known}`)}</StatusChip> : null;
}

export function StoreReview({ initial }: { readonly initial: AdminStoreDetail }) {
  const t = useT();
  const router = useRouter();
  const role = useAdminRole();
  const [store, setStore] = useState(initial);
  const path = `/v1/admin/stores/${store.id}` as const;
  const reload = () => { void apiCall<AdminStoreDetail>("GET", path).then(setStore, () => undefined); };
  const tick = useAdminAction(reload);
  const send = async (a: AdminStoreAction) => {
    setStore(await apiCall<AdminStoreDetail>("POST", `${path}/actions`, a));
    router.refresh(); // the rail badge and the list count
  };
  const show = (s: AdminStoreDetail) => { setStore(s); router.refresh(); };
  const onTick = async (key: ReviewCheckKey, done: boolean) => {
    if (await tick.run(() => send({ action: "check", expected_version: store.version, key, done }))) sayDone(t(done ? "admin.stores.did.check" : "admin.stores.did.uncheck"));
  };
  const reviewing = store.status === "READY_FOR_REVIEW" || store.status === "SUSPENDED";
  const side = reviewing || decisionsFor(role, store.status).length > 0;
  return (
    <>
      <AdminHeader title={store.name} subtitle={`${store.city}, ${store.province}`} actions={<StatusNow store={store} />} />
      <PageBody>
        <Link href={`/admin/stores?status=${store.status === "DRAFT" || store.status === "RETIRED" ? "READY_FOR_REVIEW" : store.status}`}
          className="-mt-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-[15px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"><Icon icon={BackIcon} size={16} />{t("admin.stores.back")}</Link>
        {tick.error ? <Banner tone="danger">{tick.error}</Banner> : null}
        <div className={cx("grid items-start gap-6", side && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
          <div className="flex min-w-0 flex-col gap-6">
            {store.stops.length > 0 || (store.status === "SUSPENDED" && store.pause_reason === "FOOD_SAFETY") ? <SafetyStops store={store} onStore={show} onStale={reload} /> : null}
            <StoreFacts store={store} />
            <SamplePrices store={store} />
            <PermitReview store={store} onStore={show} onStale={reload} />
            <JoinedVia store={store} send={send} onStale={reload} />
          </div>
          {side ? (
            <div className={SIDE}>
              <StoreDecision store={store} send={send} onStale={reload} />
              {reviewing ? <><ReviewChecks store={store} busy={tick.busy} onTick={(key, done) => void onTick(key, done)} /><Blockers store={store} /></> : null}
            </div>
          ) : null}
        </div>
      </PageBody>
    </>
  );
}
