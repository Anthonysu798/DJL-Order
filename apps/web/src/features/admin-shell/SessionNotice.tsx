// "You'll be signed out soon": shown a few minutes before the console session ends (09 §1), under the top bar wherever
// the page is scrolled. It never takes the focus: someone may be typing. Idle → "Stay signed in" or "Sign out"; the
// 8-hour limit can't be moved, so that notice only says when; once this device's clock says it is over, the way to
// the sign-in page.
"use client";
import { useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, toast } from "@maple/ui";
import { useState } from "react";
import { ENDED_HREF, useSessionEnd } from "./useSessionEnd.ts";
import { useSignOut } from "./useSignOut.ts";

export function SessionNotice() {
  const t = useT();
  const { notice, stay } = useSessionEnd();
  const { signOut, leaving } = useSignOut();
  const [staying, setStaying] = useState(false);
  if (notice.kind === "none") return null;
  const keep = async () => {
    setStaying(true);
    const ok = await stay();
    setStaying(false);
    if (!ok) toast({ tone: "danger", title: t("staffSession.stayFailed"), body: t("staffSession.stayFailedBody") });
  };
  const out = <Button variant="ghost" size="sm" busy={leaving} onClick={signOut}>{t("shell.account.signOut")}</Button>;
  const action = notice.kind === "over" ? <a href={ENDED_HREF} className={buttonVariants({ variant: "primary", size: "sm" })}>{t("staffSession.signIn")}</a>
    : notice.kind === "idle" ? <span className="flex shrink-0 flex-wrap items-center gap-2">{out}<Button variant="primary" size="sm" busy={staying} onClick={() => void keep()}>{t("staffSession.stay")}</Button></span>
    : out;
  return (
    <div role="alert" className="sticky top-14 z-20 px-4 pt-3 sm:px-6">
      <Banner tone="warning" action={action}>
        <span className="font-medium text-ink">{t(`staffSession.${notice.kind}.title`)}</span>{" "}
        {notice.kind === "over" ? t("staffSession.over.body") : t(`staffSession.${notice.kind}.body`, { count: notice.minutes })}
      </Banner>
    </div>
  );
}
