// One person's data, held only in this page's memory: save it as a file or print it (EC-202). Leaving forgets it. On paper
// it is the only thing on the page.
"use client";
import { useT } from "@maple/i18n";
import { Banner, Button, Panel, PrinterIcon } from "@maple/ui";
import { saveJson } from "../api/index.ts";

export type Copy = Readonly<Record<string, unknown>>;

export function PersonalCopy({ id, data, onHide }: { readonly id: string; readonly data: Copy; readonly onHide: () => void }) {
  const t = useT();
  return (
    <div data-print-only className="print:text-black">
      <Panel title={t("tools.privacy.copyTitle")} description={<span className="m-code">{id}</span>}>
        <div className="flex flex-col gap-5">
          <div className="print:hidden"><Banner tone="warning">{t("tools.privacy.once")}</Banner></div>
          {/* The file carries the request's number, never the person's name or email. */}
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="primary" onClick={() => saveJson(data, `maple-data-${id.slice(-8)}.json`)}>{t("tools.privacy.download")}</Button>
            <Button icon={PrinterIcon} onClick={() => window.print()}>{t("tools.privacy.print")}</Button>
            <Button variant="ghost" onClick={onHide}>{t("tools.privacy.hide")}</Button>
          </div>
          {Object.entries(data).map(([k, v]) => (
            <section key={k} className="min-w-0 border-t border-line pt-4">
              <h3 className="text-[15px] font-medium text-ink">{k}</h3>
              <pre className="mt-2 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink-muted">{JSON.stringify(v, null, 2)}</pre>
            </section>
          ))}
        </div>
      </Panel>
    </div>
  );
}
