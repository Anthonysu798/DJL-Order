// One email when DJL Order opens in a city (EC-003). Pressing the button is the consent, and what it covers is written right
// above it; there is no other box (CASL).
"use client";
import type { WaitlistKind } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, ArrowDown01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { PROVINCES } from "../address-form/index.ts";
import { ApiFailure, apiCall } from "../api/index.ts";
import { KitField } from "../shop-kit/index.ts";
import { cityOf } from "./waitlistLink.ts";
import { Failed, looksLikeEmail, SendButton, Sent } from "./WaitlistParts.tsx";

type Province = (typeof PROVINCES)[number] | "";
type Problem = "email" | "city" | "province" | "busy" | "failed";
const problemOf = (e: unknown): Problem => (e instanceof ApiFailure && e.code === "RATE_LIMITED" ? "busy" : e instanceof ApiFailure && e.code === "VALIDATION_FAILED" ? "email" : "failed");

function LeaveLink() {
  const t = useT();
  return <p className="wl-leave"><Link href="/waitlist/leave" className="wb-lk">{t("waitlist.leave.link")}</Link></p>;
}

/** The kit's select with its label inside. Starts empty and is never guessed: the wrong province would never match a
 * city that opens. */
function ProvinceField({ value, onChange, error }: { readonly value: Province; readonly onChange: (next: Province) => void; readonly error: string | undefined }) {
  const t = useT();
  return (
    <div className="fw">
      <label className={error ? "fl wb-sel bad" : "fl wb-sel"}>
        <select id="waitlist-province" autoComplete="address-level1" required value={value} onChange={(e) => onChange(PROVINCES.find((p) => p === e.target.value) ?? "")}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "waitlist-province-error" : undefined}>
          <option value="">–</option>
          {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <span className="fl-l">{t("checkout.address.province")}</span>
        <Icon icon={ArrowDown01Icon} className="i" />
      </label>
      {error ? <p id="waitlist-province-error" className="err" role="alert"><Icon icon={AlertCircleIcon} className="i s" />{error}</p> : null}
    </div>
  );
}

export function WaitlistForm({ kind, city: first }: { readonly kind: WaitlistKind; readonly city: string }) {
  const t = useT();
  const locale = useLocale();
  const words = kind === "CUSTOMER" ? "customer" : "restaurant";
  const [email, setEmail] = useState("");
  const [city, setCity] = useState(first);
  const [province, setProvince] = useState<Province>("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState(false);

  const send = async () => {
    if (!looksLikeEmail(email)) return setProblem("email");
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
      <Sent title={t("waitlist.doneTitle")} body={t(`waitlist.${words}.done`, { place: city.trim() })}
        action={kind === "CUSTOMER" ? <Link href="/search" className="btn w d press">{t("waitlist.lookElsewhere")}</Link> : undefined}>
        <LeaveLink />
      </Sent>
    );
  }
  return (
    <form method="post" noValidate className="wl-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {problem === "busy" || problem === "failed" ? <Failed>{t(`waitlist.problem.${problem}`)}</Failed> : null}
      <div className="wl-place">
        <KitField label={t("waitlist.city")} autoComplete="address-level2" required maxLength={40} value={city} onChange={(e) => setCity(e.target.value)}
          error={problem === "city" ? t("waitlist.problem.city") : undefined} />
        <ProvinceField value={province} onChange={setProvince} error={problem === "province" ? t("waitlist.problem.province") : undefined} />
      </div>
      <KitField label={t("waitlist.email")} type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)}
        error={problem === "email" ? t("waitlist.problem.email") : undefined} />
      <p className="wl-promise">{t(`waitlist.${words}.promise`)}</p>
      <SendButton busy={busy}>{t("waitlist.submit")}</SendButton>
      <LeaveLink />
    </form>
  );
}
