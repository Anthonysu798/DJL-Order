// Step 3, for somebody new: the name the account is made with. The code was already right, so the same code finishes
// the account here. Offers by email are a separate yes, off until the person turns it on (CASL), and saved only after
// the account exists.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, Mail01Icon, Tick02Icon, UserIcon } from "@maple/ui";
import { useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { KitField } from "../shop-kit/index.ts";
import { cleanName, initialsOf, NAME_MAX, nameMissing, orderLabel } from "./signInFields.ts";
import { AgreeLine, FieldTick, nth, problemText } from "./signInLines.tsx";
import type { SignIn } from "./useSignIn.ts";

/** What a restaurant reads on the order, as the names are typed. */
function OrderLabel({ first, last }: { readonly first: string; readonly last: string }) {
  const t = useT();
  const label = orderLabel(first, last);
  return (
    <div className="wb-tk" aria-live="polite">
      <span className={label ? "wb-tk-a" : "wb-tk-a wb-e"} aria-hidden="true">{label ? initialsOf(first, last) : <Icon icon={UserIcon} className="i s" />}</span>
      <span className="wb-tk-t"><span>{t("signup.label.title")}</span><b className={label ? undefined : "wb-e"}>{label || t("signup.label.empty")}</b></span>
      <span className="wb-tk-r" aria-hidden="true">{t("signup.label.kind")}</span>
    </div>
  );
}

export function DetailsStep({ signIn, base }: { readonly signIn: SignIn; readonly base: string }) {
  const t = useT();
  const { flow } = signIn;
  // An error waits until they left that field empty, or tried to go on.
  const [seen, setSeen] = useState({ first: false, last: false });
  const missing = { first: nameMissing(flow.first), last: nameMissing(flow.last) };
  const ready = !missing.first && !missing.last;
  const busy = flow.creating || flow.done;
  const off = !ready || busy;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!ready) return setSeen({ first: true, last: true });
    signIn.create();
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || ready) return;
    e.preventDefault();
    setSeen({ first: true, last: true });
  }
  const field = (which: "first" | "last") => ({
    maxLength: NAME_MAX, readOnly: busy, onKeyDown: onKey, value: flow[which],
    onChange: (e: ChangeEvent<HTMLInputElement>) => { const value = cleanName(e.target.value); signIn.name(which === "first" ? { first: value } : { last: value }); },
    onBlur: () => { if (missing[which]) setSeen((s) => ({ ...s, [which]: true })); },
    error: seen[which] && missing[which] ? t(`signup.errors.${which}`) : null,
    end: <FieldTick show={!missing[which]} />,
  });

  return (
    <div className="csi">
      <p className="wb-eye rise"><i />{t("signup.lastStep")}</p>
      <h1 className="wb-h rise">{t("signup.heading")}</h1>
      <p className="wb-lead rise" style={nth(1)}>{t("signup.lead")}</p>
      <div className="wb-who rise" style={nth(2)}>
        <span className="ic" aria-hidden="true"><Icon icon={Mail01Icon} className="i s" /></span>
        <span className="tx">{flow.email}<span>{t("signup.emailKind")}</span></span>
        <span className="wb-tag"><Icon icon={Tick02Icon} className="i" />{t("signup.verified")}</span>
      </div>
      <form method="post" className="wb-dform rise" style={nth(3)} noValidate onSubmit={submit}>
        <div className="two">
          <KitField label={t("signup.firstName")} name="given-name" autoComplete="given-name" autoFocus {...field("first")} />
          <KitField label={t("signup.lastName")} name="family-name" autoComplete="family-name" {...field("last")} />
        </div>
        <OrderLabel first={flow.first} last={flow.last} />
        <button type="button" className="ck" role="checkbox" aria-checked={flow.offers} disabled={busy} onClick={() => signIn.name({ offers: !flow.offers })}>
          <span className="bx"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" /></svg></span>
          <span><span className="wb-ck-t">{t("signup.offers.title")}</span><span className="m wb-ck-m">{t("signup.offers.note")}</span></span>
        </button>
        {flow.offersUnsaved ? (
          <a className="btn k d lg press wb-wide wb-go" href={signIn.next}>{t("signup.continue")}</a>
        ) : (
          <button type="submit" className="btn k d lg press wb-wide wb-go" disabled={off} aria-disabled={off} aria-busy={busy}>
            {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{busy ? t("signup.creating") : t("signup.submit")}
          </button>
        )}
        <div className="wb-st">
          {flow.offersUnsaved ? <p role="status"><Icon icon={AlertCircleIcon} className="i" /><span>{t("signup.offersUnsaved")}</span></p>
            : flow.problem ? <p className="no" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{problemText(t, flow.problem, "signup.errors.generic")}</span></p> : null}
        </div>
        <AgreeLine base={base} sentence="signup.agree" className="fine wb-terms" />
      </form>
    </div>
  );
}
