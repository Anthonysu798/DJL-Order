// A page that failed to render, in the reader's language (inside the root layout, so the i18n provider is there).
// Never shows the error's message: it can carry server detail (AGENTS §5); the digest is enough for support.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, Blank, Button } from "@maple/ui";

export default function PageError({ error, reset }: { readonly error: Error & { digest?: string }; readonly reset: () => void }) {
  const t = useT();
  return (
    <main id="main" className="m-plain min-h-dvh px-4" role="alert">
      <Blank page icon={AlertIcon} title={<h1>{t("common.states.errorTitle")}</h1>}
        body={<>{t("common.states.errorBody")}{error.digest ? <span className="m-tnum mt-2 block text-sm text-ink-subtle">{error.digest}</span> : null}</>}
        action={<Button variant="primary" size="lg" shape="key" onClick={reset}>{t("common.actions.retry")}</Button>} />
    </main>
  );
}
