// "Where are you?" The input has no name on purpose: if the page is submitted before its script has loaded, the browser
// has nothing to put in the address bar.
"use client";
import { useT } from "@maple/i18n";
import { Button, Field, LocationIcon, NearMeIcon } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { parsePlace, placeFromPosition, type Place } from "./place.ts";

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
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Field className="min-w-0 flex-1" icon={LocationIcon} inputClassName="text-base" label={t("shop.place.label")} hint={t("shop.place.hint")} error={error}
          value={typed} onChange={(e) => { setTyped(e.target.value); setProblem(null); }} autoComplete="postal-code" autoCapitalize="characters" spellCheck={false} maxLength={120} enterKeyHint="search" />
        <Button type="submit" variant="primary" size="lg" shape="key" className="sm:mt-[27px]">{t("shop.place.find")}</Button>
      </div>
      <Button variant="ghost" shape="key" flush="start" icon={NearMeIcon} busy={locating} onClick={locate} className="w-fit">{t(locating ? "shop.place.locating" : "shop.place.useLocation")}</Button>
    </form>
  );
}
