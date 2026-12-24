// Paying with the saved card, from the button to the answer. One live region stays in place the whole time, so each
// change is read out; one filled button at most; no way to pay twice while the outcome is open (06 §5.9b, §8).
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useRef, type ReactNode } from "react";
import { Button, ExternalIcon, Icon, Notice } from "../controls/index.ts";
import { errorText } from "../host/index.ts";
import type { SavedPayOffer } from "../payloads/index.ts";
import type { PayStep } from "./useSavedPay.ts";

export interface PayPanelProps {
  readonly offer: SavedPayOffer;
  readonly step: Exclude<PayStep, { kind: "placed" }> | null;
  /** Another action of the card is under way. */
  readonly busy: "link" | "total" | "other" | null;
  readonly onPay: () => void;
  readonly onLink: () => void;
  readonly onTotal: () => void;
  readonly onAsk: (message: string) => void;
  readonly onTerms: () => void;
}

type Result = Exclude<NonNullable<PayPanelProps["step"]>, { kind: "sending" }>;

function useResultText(): (step: Result) => string {
  const t = useT();
  return (step) => {
    switch (step.kind) {
      case "page": return step.reason === "NOT_ALLOWED" ? t("agent.pay.notAllowed") : t(`agent.savedPay.${step.reason}`);
      case "refused": return step.reason === "store" ? t("agent.pay.store", { problem: storeProblem(step.code) }) : t(`agent.pay.${step.reason}`);
      case "locked": return t("agent.pay.locked");
      case "unknown": return t("agent.pay.unknown");
      case "noTools": return t("agent.pay.noTools");
    }
  };
  function storeProblem(code: string): string {
    return errorText(t, { code: code === "MERCHANT_PAYMENTS_UNAVAILABLE" ? "STORE_NOT_ORDERABLE" : code, message: "" });
  }
}

function NextStep({ step, busy, onPay, onLink, onTotal, onAsk }: { readonly step: Result } & Omit<PayPanelProps, "offer" | "step" | "onTerms">): ReactNode {
  const t = useT();
  const idle = busy === null;
  switch (step.kind) {
    case "page":
      return (
        <Button variant="primary" block busy={busy === "link"} disabled={!idle} onClick={onLink}>
          {t(step.reason === "DECLINED" ? "agent.pay.other" : "agent.checkout.pay")}<Icon icon={ExternalIcon} />
        </Button>
      );
    case "refused":
      return <Button variant="primary" block busy={busy === "total"} disabled={!idle} onClick={onTotal}>{t("agent.widget.getTotal")}</Button>;
    case "unknown":
      return (
        <>
          <Button variant="primary" block onClick={onPay}>{t("agent.pay.check")}</Button>
          <Button block onClick={() => onAsk(t("agent.pay.askMessage"))}>{t("agent.pay.ask")}</Button>
        </>
      );
    case "locked":
      return <Button block onClick={() => onAsk(t("agent.pay.askMessage"))}>{t("agent.pay.ask")}</Button>;
    case "noTools":
      return <Button variant="primary" block onClick={() => onAsk(t("agent.pay.linkMessage"))}>{t("agent.pay.askLink")}</Button>;
  }
}

/** The button that was tapped is gone: keep the keyboard here, unless the person has moved on, say to the chat's own field. */
export function takeFocus(el: HTMLElement | null): void {
  if (document.hasFocus() && (document.activeElement === null || document.activeElement === document.body)) el?.focus({ preventScroll: true });
}

export function PayPanel({ offer, step, busy, onPay, onLink, onTotal, onAsk, onTerms }: PayPanelProps) {
  const t = useT();
  const locale = useLocale();
  const resultText = useResultText();
  const sending = step?.kind === "sending";
  const result = step && step.kind !== "sending" ? step : null;
  const declined = result?.kind === "page" && result.reason === "DECLINED";
  const ref = useRef<HTMLDivElement>(null);
  const kind = step?.kind;
  useEffect(() => { if (kind) takeFocus(ref.current); }, [kind]);
  const card = t("agent.pay.card", { brand: t(`agent.pay.brand.${offer.brand}`), last4: offer.last4 });
  return (
    <div className="w-pay" ref={ref} tabIndex={-1}>
      {!result && <p className="w-small">{t("agent.pay.soldBy", { name: offer.seller.legal_name, address: offer.seller.address })}</p>}
      {!result && (
        <Button variant="primary" block busy={sending} disabled={busy !== null} onClick={onPay}>
          {t("agent.pay.button", { total: formatCents(offer.amount_cents, locale), card })}
        </Button>
      )}
      {!result && (
        <p className="w-small">{t("agent.pay.agree")} <button type="button" className="w-inline-link" onClick={onTerms}>{t("agent.pay.terms")}</button></p>
      )}
      {step === null && <Button variant="quiet" block busy={busy === "link"} disabled={busy !== null} onClick={onLink}>{t("agent.pay.other")}</Button>}
      <div className="w-pay__say" role={declined ? "alert" : "status"}>
        {sending && <p className="w-small w-pay__wait">{t(step.slow ? "agent.savedPay.waiting" : "agent.savedPay.sending")}</p>}
        {result && <Notice tone={declined ? "danger" : "warning"} live={false}>{resultText(result)}</Notice>}
      </div>
      {result && <NextStep step={result} busy={busy} onPay={onPay} onLink={onLink} onTotal={onTotal} onAsk={onAsk} />}
    </div>
  );
}
