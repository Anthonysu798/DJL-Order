// What every widget shows around its own view: the skeleton until the host delivers the tool result (and forever when
// opened outside a host), the error state for a failed or cancelled tool, otherwise the widget itself.
import { I18nProvider, useT, type Locale } from "@maple/i18n/agent";
import { useEffect, type ReactNode } from "react";
import { ErrorState, Skeleton } from "../controls/index.ts";
import { errorText, type HostBridge, type HostSnapshot, type ToolOutcome } from "../host/index.ts";
import { applyDocument } from "../theme/index.ts";

export interface WidgetContext {
  readonly outcome: ToolOutcome;
  readonly bridge: HostBridge;
  readonly locale: Locale;
  readonly timeZone: string | undefined;
}

export type RenderWidget = (ctx: WidgetContext) => ReactNode;

function Body({ snapshot, render, skeletonRows }: { readonly snapshot: HostSnapshot; readonly render: RenderWidget; readonly skeletonRows: number }) {
  const t = useT();
  const { phase, result } = snapshot;
  if (phase === "failed") return <ErrorState />;
  if (!result) return <Skeleton rows={skeletonRows} />;
  if (!result.ok) return <ErrorState message={errorText(t, result.error)} />;
  return render({ outcome: result, bridge: snapshot.bridge, locale: snapshot.locale, timeZone: snapshot.timeZone });
}

export function WidgetFrame({ snapshot, render, skeletonRows = 3 }: {
  readonly snapshot: HostSnapshot;
  readonly render: RenderWidget;
  readonly skeletonRows?: number;
}) {
  const { locale, theme } = snapshot;
  useEffect(() => applyDocument(locale, theme), [locale, theme]);
  return (
    <I18nProvider locale={locale}>
      <Body snapshot={snapshot} render={render} skeletonRows={skeletonRows} />
    </I18nProvider>
  );
}
