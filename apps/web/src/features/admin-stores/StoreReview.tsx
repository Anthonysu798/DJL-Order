// One store for a reviewer (specs/09 §2): facts and prices to compare on the left, ticks and the decision on the right.
"use client";
import type { AdminStoreAction, AdminStoreDetail } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, CheckCircleIcon, Icon, PageBody, Panel } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAdminAction } from "../admin-actions/index.ts";
import { AdminHeader } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { JoinedVia } from "./JoinedVia.tsx";
import { PermitReview } from "./PermitReview.tsx";
import { ReviewChecks } from "./ReviewChecks.tsx";
import { SafetyStops } from "./SafetyStops.tsx";
import { StoreDecision } from "./StoreDecision.tsx";
import { SamplePrices, StoreFacts } from "./StoreFacts.tsx";

export function StoreReview({ initial }: { readonly initial: AdminStoreDetail }) {
  const t = useT();
  const router = useRouter();
  const [store, setStore] = useState(initial);
  const path = `/v1/admin/stores/${store.id}` as const;
  const reload = () => { void apiCall<AdminStoreDetail>("GET", path).then(setStore, () => undefined); };
  const tick = useAdminAction(reload);
  const send = async (a: AdminStoreAction) => {
    setStore(await apiCall<AdminStoreDetail>("POST", `${path}/actions`, a));
    router.refresh(); // the rail badge and the list count
  };
  const show = (s: AdminStoreDetail) => { setStore(s); router.refresh(); };
  const reviewing = store.status === "READY_FOR_REVIEW" || store.status === "SUSPENDED";
  return (
    <>
      <AdminHeader title={store.name} subtitle={`${store.city}, ${store.province}`} />
      <PageBody>
        <Link href={`/admin/stores?status=${store.status === "DRAFT" || store.status === "RETIRED" ? "READY_FOR_REVIEW" : store.status}`}
          className="-mt-2 inline-flex min-h-11 w-fit items-center text-[15px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{t("admin.stores.back")}</Link>
        {tick.error ? <Banner tone="danger">{tick.error}</Banner> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            {store.stops.length > 0 || (store.status === "SUSPENDED" && store.pause_reason === "FOOD_SAFETY") ? <SafetyStops store={store} onStore={show} onStale={reload} /> : null}
            <StoreFacts store={store} />
            <SamplePrices store={store} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            {reviewing ? (
              <>
                <ReviewChecks store={store} busy={tick.busy} onTick={(key, done) => void tick.run(() => send({ action: "check", expected_version: store.version, key, done }))} />
                <Panel title={t("admin.stores.blockers")} description={t("admin.stores.automatic")}>
                  {store.blockers.length === 0 ? (
                    <p className="flex items-center gap-2 text-[15px] text-success"><Icon icon={CheckCircleIcon} size={18} />{t("admin.stores.noBlockers")}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {store.blockers.map((b) => <li key={b} className="flex items-center gap-2 text-[15px] text-ink"><Icon icon={AlertIcon} size={17} className="shrink-0 text-warning" />{t(`onboarding.blocker.${b}`)}</li>)}
                    </ul>
                  )}
                </Panel>
              </>
            ) : null}
            <PermitReview store={store} onStore={show} onStale={reload} />
            <StoreDecision store={store} send={send} onStale={reload} />
            <JoinedVia store={store} send={send} onStale={reload} />
          </div>
        </div>
      </PageBody>
    </>
  );
}
