// Upload a menu spreadsheet (specs/02 §5.2, CAT-015): template, file, then what joined the draft and which rows didn't.
"use client";
import { MENU_CSV_MAX_BYTES, type MenuCsvImportResponse } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { Banner, Button, buttonVariants, cx, Sheet } from "@maple/ui";
import { useState } from "react";
import { saveFile, type ApiFailure } from "../api/index.ts";
import { menuTemplate } from "./menuTemplate.ts";

const FILE_PROBLEMS = ["CSV_ENCODING", "CSV_EMPTY", "CSV_TOO_MANY_ROWS", "CSV_BROKEN_QUOTES", "CSV_MISSING_COLUMNS", "CSV_MENU_TOO_LARGE"] as const;
const SHOWN = 100;

function problemKey(failure: ApiFailure): MessageKey {
  if (failure.code === "PAYLOAD_TOO_LARGE") return "menu.csv.file.tooBig";
  if (failure.code === "RATE_LIMITED") return "menu.csv.file.tooMany";
  const known = FILE_PROBLEMS.find((p) => p === failure.details["reason"]);
  return known ? `menu.csv.file.${known}` : "shell.errors.actionFailed";
}

function Skipped({ result }: { readonly result: MenuCsvImportResponse }) {
  const t = useT();
  return (
    <section aria-labelledby="csv-skipped" className="flex flex-col gap-2">
      <h3 id="csv-skipped" className="font-medium text-ink">{t("menu.csv.skipped", { count: result.skipped_rows })}</h3>
      {result.added + result.updated > 0 ? <p className="text-sm text-ink-muted">{t("menu.csv.skippedHint")}</p> : null}
      <ul className="divide-y divide-line border-t border-line">
        {result.row_errors.slice(0, SHOWN).map((e) => (
          <li key={`${e.line}-${e.column}`} className="flex flex-col gap-0.5 py-2.5 text-[15px]">
            <span className="m-tnum text-sm text-ink-subtle">{t("menu.csv.row", { line: e.line, column: e.column })}</span>
            <span className="text-ink">{t(`menu.csv.problem.${e.problem}`)}</span>
          </li>
        ))}
      </ul>
      {result.row_errors.length > SHOWN ? <p className="text-sm text-ink-muted">{t("menu.csv.more")}</p> : null}
    </section>
  );
}

function HowTo() {
  const t = useT();
  const example = "rounded-sm bg-sunken px-3 py-2 font-mono text-sm break-words text-ink";
  return (
    <section aria-labelledby="csv-how" className="flex flex-col gap-2 border-t border-line pt-4 text-sm text-ink-muted">
      <h3 id="csv-how" className="text-[15px] font-medium text-ink">{t("menu.csv.howTitle")}</h3>
      <p>{t("menu.csv.howSizes")}</p>
      <p className={example}>{t("menu.csv.sample.sizes")}</p>
      <p>{t("menu.csv.howGroups")}</p>
      <p className={example}>{t("menu.csv.sample.groups")}</p>
      <p>{t("menu.csv.howAgain")}</p>
    </section>
  );
}

export function CsvImport({ open, onOpenChange, pending, onUpload }: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly pending: boolean;
  readonly onUpload: (file: File) => Promise<MenuCsvImportResponse | ApiFailure>;
}) {
  const t = useT();
  const locale = useLocale();
  const [result, setResult] = useState<MenuCsvImportResponse | null>(null);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const download = () => saveFile(new Blob([menuTemplate(t, locale)], { type: "text/csv;charset=utf-8" }), t("menu.csv.fileName"));
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    setProblem(null);
    if (file.size > MENU_CSV_MAX_BYTES) return setProblem("menu.csv.file.tooBig");
    const r = await onUpload(file);
    if (r instanceof Error) setProblem(problemKey(r));
    else setResult(r);
  };
  const saved = result !== null && result.added + result.updated > 0;
  return (
    <Sheet busy={pending} open={open} onOpenChange={(o) => { if (!o) { setResult(null); setProblem(null); } onOpenChange(o); }} closeLabel={t("common.actions.close")} title={t("menu.csv.title")} description={t("menu.csv.body")}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <label className={cx(buttonVariants({ variant: "primary" }), "cursor-pointer has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:ring-2 has-focus-visible:ring-focus has-focus-visible:ring-offset-2")}>
            {pending ? t("menu.csv.busy") : t("menu.csv.choose")}
            <input type="file" accept=".csv,text/csv" disabled={pending} className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <Button variant="ghost" onClick={download}>{t("menu.csv.template")}</Button>
        </div>
        {problem ? <Banner tone="danger">{t(problem)}</Banner> : null}
        {result ? <Banner tone={saved ? "info" : "danger"}>{saved ? t("menu.csv.done", { added: result.added, updated: result.updated }) : t("menu.csv.none")}</Banner> : null}
        {result && result.row_errors.length > 0 ? <Skipped result={result} /> : null}
        <HowTo />
      </div>
    </Sheet>
  );
}
