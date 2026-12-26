// What sits under the status card on the order page (07 UX-007): where to collect the order and the way there, who is
// bringing it, and somewhere else to eat when the restaurant could not take it. No map: the API has an address, not a
// position, so the way there is a link the phone hands to its own maps app.
"use client";
import { useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon, Location01Icon, Navigation03Icon, Scooter01Icon } from "@maple/ui";
import Link from "next/link";
import { directionsLink } from "../map-link/index.ts";
import type { TrackedOrder } from "./trackingModel.ts";

/** Where to collect it, and the way there (07 §6). Only the address goes in the link, never a name or a note. */
export function PickupPlace({ address, storeName }: { readonly address: string; readonly storeName: string }) {
  const t = useT();
  return (
    <section aria-labelledby="track-pickup-place" className="trk-sec">
      <h2 id="track-pickup-place">{t("tracking.place.title")}</h2>
      <div className="wb-card wb-pad pkr">
        <span className="wb-ic" aria-hidden><Icon icon={Location01Icon} className="i" /></span>
        <div className="pkr-tx"><p>{address}</p><p className="m">{storeName}</p></div>
        <a href={directionsLink(address)} target="_blank" rel="noopener noreferrer" className="btn k d press"><Icon icon={Navigation03Icon} className="i" />{t("track.pickupPlace.directions")}</a>
      </div>
    </section>
  );
}

/** First name of whoever carries the order, once the API knows it. The restaurant's own driver is never a "courier" (05 §5). */
export function CarrierRow({ name, storeName, ownDriver }: { readonly name: string; readonly storeName: string; readonly ownDriver: boolean }) {
  const t = useT();
  return (
    <div className="wb-card trk-sec">
      <div className="wb-row">
        <span className="wb-ic" aria-hidden><Icon icon={Scooter01Icon} className="i" /></span>
        <p className="wb-tx"><b>{name}</b><span>{ownDriver ? t("tracking.carrier.driver", { store: storeName }) : t("tracking.carrier.courier")}</span></p>
      </div>
    </div>
  );
}

/** The restaurant said no or never answered: somewhere else to eat, one tap away (EC-080, EC-084). */
export function AlternativesPanel({ stores }: { readonly stores: NonNullable<TrackedOrder["alternatives"]> }) {
  const t = useT();
  return (
    <section aria-labelledby="track-alternatives" className="trk-sec trk-alt">
      <h2 id="track-alternatives">{t("track.alternatives.title")}</h2>
      <p className="m">{t("track.alternatives.lead")}</p>
      <ul className="wb-card">
        {stores.map((s) => (
          <li key={s.slug}>
            <Link href={`/s/${s.slug}`} className="wb-row">
              <span className="wb-tx"><b>{s.name}</b>{s.ready_in_min ? <span>{t("track.alternatives.ready", { minutes: s.ready_in_min })}</span> : null}</span>
              <Icon icon={ArrowRight01Icon} className="i s" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
