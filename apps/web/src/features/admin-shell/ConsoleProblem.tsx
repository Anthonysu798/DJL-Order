// A console page that failed to load. Says what happened in plain words and never shows the error itself: it can carry
// server detail (AGENTS §5). The short code is what support asks for.
"use client";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { ConsoleEmpty } from "./ConsoleEmpty.tsx";

export function ConsoleProblem({ code, onRetry }: { readonly code?: string | undefined; readonly onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:pr-6 sm:pl-3">
      <div className="m-card">
        <ConsoleEmpty art="ticket" title={<h1>{t("common.states.errorTitle")}</h1>}
          body={<>{t("staffConsole.problem.body")}{code ? <span className="m-code mt-2 block text-ink-subtle">{t("staffConsole.problem.code", { code })}</span> : null}</>}
          action={<Button variant="primary" onClick={onRetry}>{t("common.actions.retry")}</Button>} />
      </div>
    </div>
  );
}
