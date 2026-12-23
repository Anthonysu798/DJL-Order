// One email when DJL Order opens in a city (EC-003). Pressing the button is the consent, and what it covers is written right
// above it; there is no other box (CASL).
"use client";
import type { WaitlistKind } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Banner, Button, CheckCircleIcon, EmptyState, Field } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { PROVINCES } from "../address-form/index.ts";
import { ApiFailure, apiCall } from "../api/index.ts";
import { cityOf } from "./waitlistLink.ts";

type Problem = "email" | "city" | "province" | "busy" | "failed";
const problemOf = (e: unknown): Problem => (e instanceof ApiFailure && e.code === "RATE_LIMITED" ? "busy" : e instanceof ApiFailure && e.code === "VALIDATION_FAILED" ? "email" : "failed");

function LeaveLink() {
  const t = useT();
  return <p className="text-center text-sm"><Link href="/waitlist/leave" className="inline-flex min-h-11 items-center text-ink-muted underline underline-offset-4 hover:text-ink">{t("waitlist.leave.link")}</Link></p>;
}

export function WaitlistForm({ kind, city: first }: { readonly kind: WaitlistKind; readonly city: string }) {
  const t = useT();
  const locale = useLocale();
  const words = kind === "CUSTOMER" ? "customer" : "restaurant";
  const [email, setEmail] = useState("");
  const [city, setCity] = useState(first);
  const [province, setProvince] = useState<(typeof PROVINCES)[number] | "">("") /* never guessed: the wrong one would never match a city that opens */;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState(false);

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setProblem("email");
    if (!cityOf(city)) return setProblem("city");
    if (!province) return setProblem("province");
    setBusy(true);
    setProblem(null);
    try {
      await apiCall("POST", "/v1/waitlist", { kind, email: email.trim(), place: city.trim(), province, locale });
      setDone(true);
    } catch (e) { setProblem(problemOf(e)); }
    setBusy(false);
  };

  if (done) {
    return (
      <div role="status">
        <EmptyState icon={CheckCircleIcon} title={t("waitlist.doneTitle")} body={t(`waitlist.${words}.done`, { place: city.trim() })}
          action={kind === "CUSTOMER" ? <Link href="/search" className="inline-flex min-h-11 items-center text-[15px] font-medium text-ink underline underline-offset-4">{t("waitlist.lookElsewhere")}</Link> : undefined} />
        <LeaveLink />
      </div>
    );
  }
  return (
    <form noValidate className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {problem === "busy" || problem === "failed" ? <Banner tone="danger">{t(`waitlist.problem.${problem}`)}</Banner> : null}
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <Field label={t("waitlist.city")} autoComplete="address-level2" required maxLength={40} value={city} onChange={(e) => setCity(e.target.value)}
          error={problem === "city" ? t("waitlist.problem.city") : undefined} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="waitlist-province" className="text-sm font-medium text-ink">{t("checkout.address.province")}</label>
          <select id="waitlist-province" autoComplete="address-level1" required value={province} onChange={(e) => setProvince(PROVINCES.find((p) => p === e.target.value) ?? "")}
            aria-invalid={problem === "province"} aria-describedby={problem === "province" ? "waitlist-province-error" : undefined}
            className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <option value="">–</option>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {problem === "province" ? <p id="waitlist-province-error" className="text-sm font-medium text-danger">{t("waitlist.problem.province")}</p> : null}
        </div>
      </div>
      <Field label={t("waitlist.email")} type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)}
        error={problem === "email" ? t("waitlist.problem.email") : undefined} />
      <p className="text-sm text-ink-muted">{t(`waitlist.${words}.promise`)}</p>
      <Button type="submit" variant="primary" size="lg" busy={busy}>{t("waitlist.submit")}</Button>
      <LeaveLink />
    </form>
  );
}
