// A console page that failed, shown inside the frame so the side list still works.
"use client";
import { ConsoleProblem } from "@/features/admin-shell/index.ts";

export default function ConsoleError({ error, reset }: { readonly error: Error & { digest?: string }; readonly reset: () => void }) {
  return <ConsoleProblem code={error.digest} onRetry={reset} />;
}
