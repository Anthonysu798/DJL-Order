// This friend's own dishes in a group order: to change while choosing is open, their total before tax, and "I'm done".
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, ShoppingBag01Icon } from "@maple/ui";
import { useId } from "react";
import { CartLines } from "../shop-cart/index.ts";
import { KitSwitch } from "../shop-kit/index.ts";
import { canChoose } from "./groupModel.ts";
import type { GroupPageState, useJoinedGroup } from "./useJoinedGroup.ts";

type Flow = ReturnType<typeof useJoinedGroup>;
type Joined = Extract<GroupPageState, { kind: "joined" }>;

export function YourDishes({ flow, state }: { readonly flow: Flow; readonly state: Joined }) {
  const t = useT();
  const locale = useLocale();
  const [titleId, doneId, hintId] = [useId(), useId(), useId()];
  const { group } = state;
  const open = canChoose(group);
  const total = formatCents(group.you.subtotal_cents, locale);
  return (
    <section className="go-card" aria-labelledby={titleId}>
      <div className="go-card-h"><Icon icon={ShoppingBag01Icon} className="i" /><h2 id={titleId}>{t("group.friend.yours")}</h2></div>
      {group.lines.length === 0 ? <p className="go-nil">{t("group.friend.none")}{open ? ` ${t("groupOrder.choose")}` : ""}</p> : (
        <>
          <CartLines dense lines={group.lines} busy={flow.busy} onEdit={open ? (op) => { if (op.op === "set_quantity" || op.op === "remove") void flow.change([op]); } : null} />
          <p className="bill-r go-tot"><span>{t("group.friend.yoursTotal")}</span><span>{total}</span></p>
        </>
      )}
      {open && group.limit_cents !== null ? <p className="m go-lim">{t("group.friend.limitLeft", { amount: total, limit: formatCents(group.limit_cents, locale) })}</p> : null}
      {flow.problem ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(flow.problem)}</span></p> : null}
      {open ? (
        <div className="swr">
          <div className="go-sw-tx"><p id={doneId}>{t("group.friend.imDone")}</p><p className="m" id={hintId}>{t("group.friend.imDoneHint", { organizer: group.organizer_name })}</p></div>
          <KitSwitch checked={group.you.done} disabled={flow.busy} labelledBy={doneId} aria-describedby={hintId} onChange={(on) => void flow.setDone(on)} />
        </div>
      ) : null}
    </section>
  );
}
