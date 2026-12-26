// "Where are you?" in the new look: one field with its label inside, the button beside it, and "Use my location" under
// them. The input has no name on purpose: if the page is submitted before its script has loaded, the browser has nothing
// to put in the address bar. A position is cut to about 1 km before it leaves this file (place.ts).
"use client";
import { useT } from "@maple/i18n";
import { Gps01Icon, Icon } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { KitField } from "../shop-kit/index.ts";
import { parsePlace, placeFromPosition, type Place } from "./place.ts";
import "./styles/place.css";

interface Props {
  readonly onPlace: (place: Place) => void;
  readonly initial?: string;
  /** Set when the server could not place the last answer. */
  readonly notFound?: boolean;
}

export function PlaceForm({ onPlace, initial = "", notFound = false }: Props) {
  const t = useT();
  const [typed, setTyped] = useState(initial);
  const [problem, setProblem] = useState<"invalid" | "denied" | null>(null);
  const [locating, setLocating] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const place = parsePlace(typed);
    setProblem(place ? null : "invalid");
    if (place) onPlace(place);
  };
  const locate = () => {
    if (locating) return;
    setProblem(null);
    if (!("geolocation" in navigator)) { setProblem("denied"); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const place = placeFromPosition(p.coords.latitude, p.coords.longitude);
        if (place) onPlace(place); else setProblem("denied");
      },
      () => { setLocating(false); setProblem("denied"); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 });
  };
  const error = problem ? t(`shop.place.${problem}`) : notFound ? t("shop.place.notFound") : undefined;
  return (
    <form onSubmit={submit} noValidate className="pf">
      <div className="pf-row">
        <KitField label={t("shop.place.label")} hint={t("shop.place.hint")} error={error} value={typed} onChange={(e) => { setTyped(e.target.value); setProblem(null); }}
          autoComplete="postal-code" autoCapitalize="characters" spellCheck={false} maxLength={120} enterKeyHint="search" />
        <button type="submit" className="btn k press pf-go">{t("shop.place.find")}</button>
      </div>
      <button type="button" className="btn wb-ghost press pf-loc" aria-busy={locating} onClick={locate}>
        {locating ? <span className="wb-spin" aria-hidden="true" /> : <Icon icon={Gps01Icon} className="i" />}
        <span aria-live="polite">{t(locating ? "shop.place.locating" : "shop.place.useLocation")}</span>
      </button>
    </form>
  );
}
