// Which Square location is this restaurant? One belongs to one restaurant on DJL Order; the server decides that.
"use client";
import type { PosLinkView, PosLocations } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, RadioRows, Skeleton } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { posApi, posErrorKey } from "./posApi.ts";
import { usePosAction } from "./usePosAction.ts";

interface Props { readonly storeId: string; readonly onView: (v: PosLinkView) => void; readonly onSignIn: () => void }

export function LocationPicker({ storeId, onView, onSignIn }: Props) {
  const t = useT();
  const [state, setState] = useState<PosLocations["locations"] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const { busy, run } = usePosAction(onSignIn);
  const load = useCallback(() => posApi.locations(storeId).then(({ locations }) => {
    const free = locations.filter((l) => l.state === "FREE");
    setState(locations);
    setFailure(null);
    setChosen((c) => c ?? (free.length === 1 ? free[0]?.id ?? null : null));
  }, setFailure), [storeId]);
  useEffect(() => { void load(); }, [load]);
  const leave = <Button variant="ghost" busy={busy} onClick={() => void run(async () => onView(await posApi.tabletOnly(storeId)))}>{t("pos.leave.action")}</Button>;
  if (failure) return <div className="flex flex-col items-start gap-3"><Banner tone="danger" action={<Button size="sm" onClick={() => { setFailure(null); void load(); }}>{t("common.actions.retry")}</Button>}>{t(posErrorKey(failure))}</Banner>{leave}</div>;
  if (!state) return <Skeleton className="h-28 w-full" />;
  const free = state.filter((l) => l.state === "FREE");
  const use = () => run(async () => {
    if (!chosen) return;
    try { onView(await posApi.choose(storeId, chosen)); } catch (e) { void load(); throw e; } // somebody else may have been faster
  });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] text-ink-muted">{t("pos.location.body")}</p>
      {free.length > 0
        ? <RadioRows label={t("pos.location.title")} value={chosen} onChange={setChosen} disabled={busy} rows={free.map((l) => ({ value: l.id, label: l.name, note: l.city ?? undefined }))} />
        : <Banner tone="warning">{t("pos.location.none")}</Banner>}
      {state.length > free.length ? (
        <ul className="flex flex-col gap-1 text-sm text-ink-subtle">
          {state.map((l) => (l.state === "FREE" ? null : <li key={l.id} className="break-words">{l.name}: {t(`pos.location.state.${l.state}`)}</li>))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {free.length > 0 ? <Button variant="primary" busy={busy} disabled={!chosen} onClick={() => void use()}>{t("pos.location.use")}</Button> : null}
        {leave}
      </div>
    </div>
  );
}
