// The table view every chart carries (dataviz step 6): values reachable without hover or colour.
"use client";
import { useT } from "@maple/i18n";
import type { ReactNode } from "react";

export interface ChartTableProps {
  readonly caption: string;
  readonly columns: readonly string[];
  readonly rows: ReadonlyArray<readonly [ReactNode, ...ReactNode[]]>;
}

export function ChartTable({ caption, columns, rows }: ChartTableProps) {
  const t = useT();
  return (
    <details className="group mt-2 text-sm">
      <summary className="inline-flex min-h-8 cursor-pointer items-center rounded-sm text-ink-subtle hover:text-ink">
        {t("common.charts.viewTable")}
      </summary>
      <table className="m-tnum mt-2 w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-ink-subtle">{columns.map((c) => <th key={c} scope="col" className="py-1.5 pr-4 font-medium">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line/60 last:border-0">
              {r.map((cell, j) => j === 0 ? <th key={j} scope="row" className="py-1.5 pr-4 font-normal text-ink-muted">{cell}</th> : <td key={j} className="py-1.5 pr-4 text-ink">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
