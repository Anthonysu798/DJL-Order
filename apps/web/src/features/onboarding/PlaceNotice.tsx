// A restaurant in a place that isn't open yet can still be set up as a draft (specs/09 §3.4): say so while the address is
// typed, and offer the one email for when it opens (EC-003). Asked after a pause in typing; silent when it can't be asked.
"use client";
import type { SignUpOpen } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Notice } from "@maple/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { waitlistHref } from "../waitlist/index.ts";

export function PlaceNotice({ province, city }: { readonly province: string; readonly city: string }) {
  const t = useT();
  const place = city.trim();
  const query = place.length >= 2 ? new URLSearchParams({ province, city: place }).toString() : null;
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => {
    if (!query) return;
    let current = true;
    const id = setTimeout(() => {
      apiCall<SignUpOpen>("GET", `/v1/restaurant-sign-up?${query}`).then((r) => { if (current) setClosed(r.place_open === false ? query : null); }, () => undefined);
    }, 500);
    return () => { current = false; clearTimeout(id); };
  }, [query]);
  return (
    <div role="status">
      {query && closed === query ? (
        <Notice tone="warning" action={<Link href={waitlistHref(place)} className="inline-flex min-h-11 items-center text-[15px] font-medium text-ink underline underline-offset-4">{t("areas.signUp.waitlist")}</Link>}>
          {t("areas.signUp.closed", { city: place })}
        </Notice>
      ) : null}
    </div>
  );
}
