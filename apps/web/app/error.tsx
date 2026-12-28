// A page that failed to render, in the reader's language (inside the root layout, so the i18n provider is there).
// Never shows the error's message: it can carry server detail (AGENTS §5); the digest is enough for support.
// `retry` asks the server for the page again (Next 16.3+); what was thrown is `unknown` until it is narrowed.
"use client";
import { usePathname } from "next/navigation";
import { isDashboard, SomethingWrongView } from "@/features/shop-states/index.ts";

function digestOf(error: unknown): string | undefined {
  const digest = error instanceof Error && "digest" in error ? error.digest : undefined;
  return typeof digest === "string" && digest !== "" ? digest : undefined;
}

export default function PageError({ error, retry }: { readonly error: unknown; readonly retry: () => void }) {
  const path = usePathname();
  return <SomethingWrongView standalone digest={digestOf(error)} onRetry={retry} keepTrying={isDashboard(path)} />;
}
