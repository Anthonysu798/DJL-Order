// A page that failed to render, in the reader's language (inside the root layout, so the i18n provider is there).
// Never shows the error's message: it can carry server detail (AGENTS §5); the digest is enough for support.
"use client";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";

export default function PageError({ error, reset }: { readonly error: Error & { digest?: string }; readonly reset: () => void }) {
  const t = useT();
  return (
    <main id="main" className="mx-auto flex min-h-[60dvh] w-full max-w-[560px] flex-col justify-center gap-3 px-6 py-10" role="alert">
      <h1 className="font-display text-[28px] leading-tight font-medium text-ink">{t("common.states.errorTitle")}</h1>
      <p className="text-[15px] text-ink-muted">{t("common.states.errorBody")}</p>
      {error.digest ? <p className="m-tnum text-xs text-ink-subtle">{error.digest}</p> : null}
      <Button variant="primary" className="mt-2 w-fit" onClick={reset}>{t("common.actions.retry")}</Button>
    </main>
  );
}
