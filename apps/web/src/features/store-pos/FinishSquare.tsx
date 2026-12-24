// Where Square sends the owner back (specs/02 §10.3). The code works once and only with a secret that never left our
// server; it still leaves the address bar at once, so it isn't in the history or a screenshot.
"use client";
import type { MessageKey } from "@maple/i18n";
import { useT } from "@maple/i18n";
import { Banner, buttonVariants, PageBody, Panel, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MerchantHeader } from "../merchant-shell/index.ts";
import { posApi, posErrorKey } from "./posApi.ts";

export function FinishSquare() {
  const t = useT();
  const router = useRouter();
  const started = useRef(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  useEffect(() => {
    if (started.current) return; // the code works once: a second effect run in development must not spend it
    started.current = true;
    const query = new URLSearchParams(window.location.search);
    window.history.replaceState(null, "", window.location.pathname);
    const code = query.get("code");
    const state = query.get("state");
    if (!code || !state) { setProblem(query.get("error") === "access_denied" ? "pos.finish.denied" : "pos.finish.gone"); return; }
    posApi.finish({ code, state }).then(() => router.replace("/m/settings#square"), (e: unknown) => {
      const key = posErrorKey(e);
      setProblem(key === "shell.errors.actionFailed" ? "pos.finish.gone" : key);
    });
  }, [router]);
  return (
    <>
      <MerchantHeader title={t("pos.finish.title")} />
      <PageBody>
        <Panel title={t("pos.finish.title")}>
          {problem
            ? <div className="flex flex-col items-start gap-4" role="alert"><Banner tone="warning">{t(problem)}</Banner><Link href="/m/settings#square" className={buttonVariants({ variant: "primary" })}>{t("pos.finish.back")}</Link></div>
            : <div aria-busy className="flex flex-col gap-3"><p role="status" className="text-[15px] text-ink-muted">{t("pos.finish.working")}</p><Skeleton className="h-12 w-full" /></div>}
        </Panel>
      </PageBody>
    </>
  );
}
